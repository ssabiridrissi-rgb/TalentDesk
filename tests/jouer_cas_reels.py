"""Rejoue les 24 cas de Saad et nos phrases nouvelles avec notre vrai serveur MCP et notre base.

Le résultat est écrit dans docs/tests_application.md.

Commande, depuis la racine du projet, avec Ollama lancé :
    uv run --directory ia python ../tests/jouer_cas_reels.py          (tous les cas)
    uv run --directory ia python ../tests/jouer_cas_reels.py R4 S1    (seulement ces cas)

Les cas N1 à N12 sont dans tests/cas_nouveaux.py.

Le modèle est celui de LLM_MODELE. Tout se passe dans un dossier temporaire : la vraie base ne change pas.
"""

import os
import platform
import subprocess
import sys
import time
from pathlib import Path

import httpx

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE / "tests_integration"))

import jouer_cas  # noqa: E402
from cas_nouveaux import CAS_NOUVEAUX  # noqa: E402

SIMULATION = "simulation.mcp_simule"
RAPPORT = RACINE / "docs" / "tests_application.md"


def trouver_python() -> Path:
    """Renvoie le Python du projet racine : celui de `ia` n'a pas les dépendances du serveur MCP."""
    windows = RACINE / ".venv" / "Scripts" / "python.exe"
    python = windows if os.name == "nt" else RACINE / ".venv" / "bin" / "python"
    if not python.exists():
        raise SystemExit("Lancez d'abord `uv sync` à la racine du projet.")
    return python


class ServicesReels(jouer_cas.Services):
    """Remplace le serveur simulé par le nôtre, et arrête les services aussi sur Mac et Linux."""

    def __init__(self, dossier: Path) -> None:
        super().__init__(dossier)
        self.environnement["BASE_CHEMIN"] = str(dossier / "talentdesk.db")
        self.python = trouver_python()
        subprocess.run([self.python, "-m", "base.creer_base"], cwd=RACINE, env=self.environnement, check=True)

    def lancer(self, module: str, adresse: str) -> None:
        if module != SIMULATION:
            return super().lancer(module, adresse)
        journal = (self.dossier / "mcp_server.log").open("a", encoding="utf-8")
        commande = [self.python, "-m", "mcp_server.serveur"]
        self.processus[module] = subprocess.Popen(
            commande, cwd=RACINE, env=self.environnement, stdout=journal, stderr=journal
        )
        for _essai in range(120):
            try:
                httpx.get(adresse, timeout=10)
                return None
            except httpx.HTTPError:
                time.sleep(0.5)
        raise RuntimeError(f"Le serveur MCP ne répond pas. Voir {journal.name}")

    def arreter(self, module: str) -> None:
        if os.name == "nt":
            return super().arreter(module)
        processus = self.processus.pop(module, None)
        if processus:
            processus.terminate()
            try:
                processus.wait(timeout=15)
            except subprocess.TimeoutExpired:
                processus.kill()
                processus.wait()


def ecrire_rapport(resultats: dict, modele: str) -> None:
    """Écrit le tableau des cas. Les réponses sont copiées sans être reformulées."""
    joues = [cas for cas in jouer_cas.CAS if cas["numero"] in resultats]
    reussis = sum(resultats[cas["numero"]]["reussi"] for cas in joues)
    lignes = [
        "# Tests de l'application avec le vrai serveur MCP",
        "",
        "Fichier créé par `tests/jouer_cas_reels.py`. Les réponses sont copiées telles quelles.",
        "",
        f"- Modèle : `{modele}`. Ordinateur : {platform.system()} {platform.machine()}.",
        "- Serveur MCP et base : les vrais (`mcp_server/`, `base/`).",
        f"- Cas réussis : **{reussis} sur {len(joues)}**.",
        "",
        "| Cas | Test | Entrée | Résultat attendu | Résultat obtenu | Temps | Statut |",
        "|---|---|---|---|---|---|---|",
    ]
    for cas in joues:
        resultat = resultats[cas["numero"]]
        etapes = resultat["etapes"]
        cellules = [
            cas["numero"],
            cas["titre"],
            " puis ".join(f"« {etape['message']} »" for etape in etapes),
            cas["attendu"],
            " / ".join(" ".join(etape["obtenu"]["reponse"].split())[:300] for etape in etapes),
            " + ".join(f"{etape['secondes']:.0f} s" for etape in etapes),
            "Réussi"
            if resultat["reussi"]
            else "**Échec** : " + " ; ".join(e for etape in etapes for e in etape["ecarts"]),
        ]
        lignes.append("| " + " | ".join(cellule.replace("|", "/") for cellule in cellules) + " |")
    RAPPORT.write_text("\n".join(lignes) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    jouer_cas.Services = ServicesReels
    # Le dernier cas arrête le serveur MCP : les nouveaux passent avant.
    jouer_cas.CAS[-1:-1] = CAS_NOUVEAUX
    jouer_cas.ecrire_rapport = ecrire_rapport
    jouer_cas.RESULTATS = RACINE / "donnees" / "resultats_application.json"
    jouer_cas.RESULTATS.parent.mkdir(exist_ok=True)
    jouer_cas.main()

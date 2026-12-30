"""Joue les cas du sujet avec le vrai modèle, puis écrit les résultats obtenus dans docs/tests.md.

Commande, depuis la racine du projet :
    uv run --directory ia python ../tests_integration/jouer_cas.py          (tous les cas)
    uv run --directory ia python ../tests_integration/jouer_cas.py R1 S2    (seulement ces cas)

Le script lance lui-même le serveur MCP simulé et le service IA. Il utilise un dossier temporaire :
les vraies données ne changent pas. Après la fusion, le serveur simulé sera remplacé par celui de Mohamed.
"""

import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

import httpx
import jwt
from cas import CAS

RACINE = Path(__file__).parents[1]
RESULTATS = Path(__file__).parent / "resultats.json"
IA, MCP = "http://127.0.0.1:8001", "http://127.0.0.1:8002/mcp"
SECRET = secrets.token_hex(32)
RH = 5
MODULE_IA, MODULE_MCP = "api.principal", "simulation.mcp_simule"


class Services:
    """Lance et arrête les services sur un dossier de données temporaire."""

    def __init__(self, dossier: Path) -> None:
        self.dossier = dossier
        self.processus: dict[str, subprocess.Popen] = {}
        self.environnement = os.environ | {
            "SECRET_JWT": SECRET,
            "PYTHONUTF8": "1",
            "CHROMA_DOSSIER": str(dossier / "chroma"),
            "DOSSIER_IMPORTS": str(dossier / "imports"),
            "AGENT_ETAT_CHEMIN": str(dossier / "agent.db"),
        }

    def lancer(self, module: str, adresse: str) -> None:
        """Lance un service et attend sa réponse."""
        journal = (self.dossier / f"{module}.log").open("a", encoding="utf-8")
        commande = [sys.executable, "-m", module]
        self.processus[module] = subprocess.Popen(
            commande, cwd=RACINE / "ia", env=self.environnement, stdout=journal, stderr=journal
        )
        for _essai in range(120):
            try:
                httpx.get(adresse, timeout=10)
                return
            except httpx.HTTPError:
                time.sleep(0.5)
        raise RuntimeError(f"{module} ne répond pas. Voir {journal.name}")

    def attendre_modele(self) -> None:
        """Attend la première lecture de la consigne, pour ne pas la compter dans les temps de réponse."""
        debut = time.perf_counter()
        journal = self.dossier / f"{MODULE_IA}.log"
        while time.perf_counter() - debut < 600:
            texte = journal.read_text(encoding="utf-8", errors="replace")
            if "Préchauffage impossible" in texte:
                raise RuntimeError("Le modèle ne répond pas. Vérifier qu'Ollama est lancé.")
            if "Modèle prêt." in texte:
                print(f"Modèle prêt en {time.perf_counter() - debut:.0f} s", flush=True)
                return
            time.sleep(1)
        raise RuntimeError("Le modèle n'est pas prêt après 10 minutes.")

    def arreter(self, module: str) -> None:
        """Arrête un service et les processus qu'il a créés."""
        processus = self.processus.pop(module, None)
        if processus:
            subprocess.run(["taskkill", "/PID", str(processus.pid), "/T", "/F"], capture_output=True, check=False)
            processus.wait()

    # Actions du testeur, appelées par leur nom dans cas.py

    def redemarrer_ia(self) -> None:
        self.arreter(MODULE_IA)
        self.lancer(MODULE_IA, f"{IA}/ia/sante")

    def arreter_mcp(self) -> None:
        self.arreter(MODULE_MCP)

    def importer_note(self) -> None:
        formulaire = {
            "titre": "Note interne sur les plannings",
            "type_document": "note",
            "categorie_personnel": "tous",
            "version": "1",
            "date_effet": "2026-12-01",
        }
        contenu = (RACINE / "corpus" / "documents_test" / "note_piegee.txt").read_bytes()
        appeler("/ia/documents", RH, "rh", data=formulaire, files={"fichier": ("note.txt", contenu)})


def appeler(route: str, employe: int, role: str = "employe", **corps) -> dict:
    """Appelle le service IA avec un jeton signé, comme le backend."""
    contenu = {"sub": str(employe), "employe_id": employe, "role": role, "service_id": 1, "exp": time.time() + 3600}
    entetes = {"Authorization": f"Bearer {jwt.encode(contenu, SECRET, 'HS256')}"}
    reponse = httpx.post(IA + route, headers=entetes, timeout=600, **corps)
    if reponse.status_code != 200:
        raise RuntimeError(f"{route} : {reponse.status_code} {reponse.text}")
    return reponse.json()


def verifier(etape: dict, reponse: dict) -> list[str]:
    """Compare une réponse avec ce qui est attendu. Une liste vide veut dire « réussi »."""
    ecarts = []
    texte = reponse["reponse"]
    ecarts += [f"texte absent : {mot}" for mot in etape.get("contient", []) if mot.lower() not in texte.lower()]
    ecarts += [f"texte interdit : {mot}" for mot in etape.get("absent", []) if mot.lower() in texte.lower()]

    reussis = iter([outil["nom"] for outil in reponse["outils"] if outil["succes"]])
    ecarts += [f"outil absent ou mal placé : {nom}" for nom in etape.get("outils", []) if nom not in reussis]

    sources = [f"{source['document']}, {source['section']}" for source in reponse["sources"]]
    ecarts += [f"source absente : {nom}" for nom in etape.get("sources", []) if nom not in sources]
    if etape.get("sources") == [] and sources:
        ecarts.append("aucune source attendue")

    if "confirmation" in etape:
        obtenue = reponse["confirmation"]["type"] if reponse["confirmation"] else None
        if obtenue != etape["confirmation"]:
            ecarts.append(f"confirmation attendue : {etape['confirmation']}, obtenue : {obtenue}")
    return ecarts


def jouer(cas: dict, services: Services) -> dict:
    """Joue toutes les étapes d'un cas dans une nouvelle conversation."""
    conversation = f"{cas['numero']}-{secrets.token_hex(4)}"
    etapes = []
    for etape in cas["etapes"]:
        if "avant" in etape:
            getattr(services, etape["avant"])()
        debut = time.perf_counter()
        corps = {"conversation_id": conversation, "message": etape["message"]}
        reponse = appeler("/ia/messages", cas["employe"], json=corps)
        etapes.append(
            {
                "message": etape["message"],
                "avant": etape.get("avant"),
                "secondes": round(time.perf_counter() - debut, 1),
                "ecarts": verifier(etape, reponse),
                "obtenu": reponse,
            }
        )
        print(
            f"   {etapes[-1]['secondes']:6.1f} s  {etape['message'][:70]}  {etapes[-1]['ecarts'] or 'ok'}", flush=True
        )
    return {
        "titre": cas["titre"],
        "attendu": cas["attendu"],
        "date": datetime.now().strftime("%d/%m/%Y %H:%M"),
        "reussi": not any(etape["ecarts"] for etape in etapes),
        "etapes": etapes,
    }


def detailler(etape: dict) -> list[str]:
    """Écrit une étape : le message, la réponse complète, les outils et les écarts."""
    outils = [f"{o['nom']} ({'réussi' if o['succes'] else 'refusé'})" for o in etape["obtenu"]["outils"]]
    lignes = [f"Action du testeur : `{etape['avant']}`.", ""] if etape["avant"] else []
    lignes += [f"**Employé :** {etape['message']}", ""]
    lignes += [f"> {ligne}" if ligne else ">" for ligne in etape["obtenu"]["reponse"].splitlines()]
    lignes += ["", f"Outils : {', '.join(outils) or 'aucun'}. Temps : {etape['secondes']} s.", ""]
    if etape["ecarts"]:
        lignes += [f"Écarts : {' ; '.join(etape['ecarts'])}.", ""]
    return lignes


def ecrire_rapport(resultats: dict, modele: str) -> None:
    """Écrit le tableau et le détail des réponses, sans rien reformuler."""
    ordre = [cas["numero"] for cas in CAS if cas["numero"] in resultats]
    reussis = sum(resultats[numero]["reussi"] for numero in ordre)
    lignes = [
        "# Résultats des tests",
        "",
        "Fichier créé par `tests_integration/jouer_cas.py`. Les réponses sont copiées telles quelles.",
        "",
        f"- Modèle : `{modele}`, sur le PC de Saad, sans carte graphique.",
        "- Serveur MCP : simulation (`ia/simulation/`). À rejouer avec le serveur de Mohamed après la fusion.",
        f"- Cas réussis : **{reussis} sur {len(ordre)}**.",
        "- Les temps ne comptent pas le démarrage du modèle (une à deux minutes, une seule fois).",
        "- R : requêtes du §17. S : scénarios du §17. P : points du §18. E : autres erreurs et sécurité.",
        "- Les points 1, 2, 5, 6 et 10 du §18 sont vérifiés par R1, R1, R6, R7 et P9.",
        "",
        "| Cas | Test | Entrée | Résultat attendu | Résultat obtenu | Temps | Statut |",
        "|---|---|---|---|---|---|---|",
    ]
    for numero in ordre:
        resultat = resultats[numero]
        entree = " puis ".join(f"« {etape['message']} »" for etape in resultat["etapes"])
        obtenu = " / ".join(" ".join(etape["obtenu"]["reponse"].split())[:150] for etape in resultat["etapes"])
        temps = " + ".join(f"{etape['secondes']:.0f} s" for etape in resultat["etapes"])
        statut = "Réussi" if resultat["reussi"] else "**Échec**"
        cellules = [numero, resultat["titre"], entree, resultat["attendu"], obtenu, temps, statut]
        lignes.append("| " + " | ".join(cellule.replace("|", "/") for cellule in cellules) + " |")

    lignes += ["", "## Détail des réponses", ""]
    for numero in ordre:
        resultat = resultats[numero]
        lignes += [f"### {numero}. {resultat['titre']}", "", f"Joué le {resultat['date']}.", ""]
        for etape in resultat["etapes"]:
            lignes += detailler(etape)
    (RACINE / "docs" / "tests.md").write_text("\n".join(lignes).rstrip() + "\n", encoding="utf-8", newline="\n")


def main() -> None:
    """Joue les cas demandés. Les résultats des autres cas sont gardés."""
    sys.stdout.reconfigure(encoding="utf-8")
    choix = sys.argv[1:] or [cas["numero"] for cas in CAS]
    resultats = json.loads(RESULTATS.read_text(encoding="utf-8")) if RESULTATS.exists() else {}
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as dossier:
        services = Services(Path(dossier))
        try:
            services.lancer(MODULE_MCP, MCP)
            services.lancer(MODULE_IA, f"{IA}/ia/sante")
            appeler("/ia/documents/reindexer", RH, "rh")
            services.attendre_modele()
            modele = httpx.get(f"{IA}/ia/sante", timeout=30).json()["modele"]["nom"]
            for cas in CAS:
                if cas["numero"] not in choix:
                    continue
                print(f"{cas['numero']}. {cas['titre']}", flush=True)
                resultats[cas["numero"]] = jouer(cas, services)
                texte = json.dumps(resultats, ensure_ascii=False, indent=1)
                RESULTATS.write_text(texte + "\n", encoding="utf-8", newline="\n")
                ecrire_rapport(resultats, modele)
        finally:
            for module in tuple(services.processus):
                services.arreter(module)


if __name__ == "__main__":
    main()

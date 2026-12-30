"""Lance toute l'application avec une seule commande : uv run python lancer.py

Le jour d'une démonstration : uv run python lancer.py --demo
Cette option efface la base et la recrée, pour que toutes les dates fictives soient de nouveau à venir.

Le script prépare ce qui manque (.env, base, index), démarre les quatre services dans l'ordre, puis affiche l'adresse.
Ctrl+C arrête tout. Les journaux sont dans donnees/journaux/.
"""

import argparse
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

from base.connexion import RACINE, lire_chemin

JOURNAUX = RACINE / "donnees" / "journaux"
OLLAMA = os.getenv("OLLAMA_URL", "http://localhost:11434").replace("//localhost", "//127.0.0.1")
MODELE = os.getenv("LLM_MODELE", "qwen3.5:9b")
ADRESSE = "http://localhost:5173"


def trouver(commande: str) -> str:
    """Trouve un programme. Sur Windows, npm s'appelle en réalité npm.cmd."""
    chemin = shutil.which(commande)
    if chemin is None:
        raise SystemExit(f"{commande} n'est pas installé. Voir la partie « Installation » du README.")
    return chemin


def port_ouvert(port: int) -> bool:
    for famille, adresse in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(famille) as prise:
                prise.settimeout(1)
                if prise.connect_ex((adresse, port)) == 0:
                    return True
        except OSError:
            continue
    return False


def verifier_modele() -> None:
    """Prévient si Ollama ou le modèle manque. Le reste de l'application marche sans lui."""
    if os.getenv("LLM_FOURNISSEUR", "ollama") != "ollama":
        return
    try:
        modeles = [modele["name"] for modele in httpx.get(f"{OLLAMA}/api/tags", timeout=5).json()["models"]]
    except httpx.HTTPError:
        print("Attention : Ollama n'est pas lancé. L'assistant ne répondra pas, le reste fonctionne.")
        return
    if MODELE not in modeles:
        print(f"Attention : le modèle {MODELE} manque. Lancez `ollama pull {MODELE}`, ou changez LLM_MODELE dans .env.")


def creer_env() -> None:
    """Au premier lancement, crée le fichier .env avec une clé au hasard."""
    fichier = RACINE / ".env"
    if fichier.exists() or os.getenv("SECRET_JWT"):
        return
    texte = (RACINE / ".env.example").read_text(encoding="utf-8")
    cle = f"SECRET_JWT={secrets.token_hex(32)}"
    fichier.write_text(texte.replace("SECRET_JWT=a-remplacer", cle), encoding="utf-8")
    load_dotenv(fichier)
    print("Fichier .env créé, avec une clé au hasard.")


def interface_a_installer() -> bool:
    """Vrai si l'interface n'est pas installée, ou si ses dépendances ont changé depuis."""
    frontend = RACINE / "frontend"
    installees = frontend / "node_modules" / ".package-lock.json"
    return not installees.exists() or (frontend / "package-lock.json").stat().st_mtime > installees.stat().st_mtime


def preparer(demo: bool) -> None:
    """Crée la base et l'index s'ils n'existent pas, et installe l'interface. demo : repart de données neuves."""
    creer_env()
    if len(os.getenv("SECRET_JWT", "")) < 32:
        raise SystemExit("Dans le fichier .env, mettez au moins 32 caractères au hasard dans SECRET_JWT.")
    if demo or not lire_chemin().exists():
        print("Création de la base…")
        subprocess.run([sys.executable, "-m", "base.creer_base", "--reinitialiser"], cwd=RACINE, check=True)
    if not (RACINE / os.getenv("CHROMA_DOSSIER", "donnees/chroma")).exists():
        print("Création de l'index des documents (une à deux minutes la première fois)…")
        commande = [trouver("uv"), "run", "--directory", "ia", "python", "-m", "rag.creer_index"]
        subprocess.run(commande, cwd=RACINE, check=True, stdout=subprocess.DEVNULL)
    if interface_a_installer():
        print("Installation de l'interface…")
        subprocess.run([trouver("npm"), "ci"], cwd=RACINE / "frontend", check=True, stdout=subprocess.DEVNULL)


def demarrer(nom: str, commande: list[str], dossier: Path, port: int) -> subprocess.Popen:
    """Démarre un service et attend que son port réponde."""
    chemin = JOURNAUX / f"{nom}.log"
    with chemin.open("w", encoding="utf-8") as journal:
        options = {"cwd": dossier, "stdout": journal, "stderr": subprocess.STDOUT}
        # Chaque service a son groupe : on peut arrêter aussi les programmes qu'il a lancés.
        processus = subprocess.Popen(commande, start_new_session=os.name != "nt", **options)
    for _essai in range(240):
        if processus.poll() is not None:
            break
        if port_ouvert(port):
            print(f"  {nom} : prêt")
            return processus
        time.sleep(0.5)
    arreter(processus)
    raise SystemExit(f"{nom} n'a pas démarré. Voir {chemin}")


def arreter(processus: subprocess.Popen) -> None:
    """Arrête un service et les programmes qu'il a lancés."""
    if processus.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(processus.pid), "/T", "/F"], capture_output=True, check=False)
    else:
        os.killpg(processus.pid, 15)
    try:
        processus.wait(timeout=10)
    except subprocess.TimeoutExpired:
        processus.kill()


def main() -> None:
    parseur = argparse.ArgumentParser(description="Lance TalentDesk.")
    parseur.add_argument("--demo", action="store_true", help="efface la base et recrée les données de démonstration")
    options = parseur.parse_args()
    services = [
        ("serveur MCP", [sys.executable, "-m", "mcp_server.serveur"], RACINE, 8002),
        ("service IA", [trouver("uv"), "run", "python", "-m", "api.principal"], RACINE / "ia", 8001),
        ("backend", [sys.executable, "-m", "backend.principal"], RACINE, 8000),
        ("interface", [trouver("npm"), "run", "dev"], RACINE / "frontend", 5173),
    ]
    occupes = [str(port) for *_reste, port in services if port_ouvert(port)]
    if occupes:
        raise SystemExit(f"Ports déjà utilisés : {', '.join(occupes)}. L'application est peut-être déjà lancée.")
    preparer(options.demo)
    verifier_modele()
    JOURNAUX.mkdir(parents=True, exist_ok=True)

    lances: list[subprocess.Popen] = []
    try:
        print("Démarrage…")
        for service in services:
            lances.append(demarrer(*service))
        print(f"\nTalentDesk est prêt : {ADRESSE}\nCtrl+C pour tout arrêter.")
        while all(processus.poll() is None for processus in lances):
            time.sleep(1)
        print("Un service s'est arrêté. Voir donnees/journaux/.")
    except KeyboardInterrupt:
        print("\nArrêt…")
    finally:
        # Un deuxième Ctrl+C pendant l'arrêt laisserait des services allumés.
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        for processus in reversed(lances):
            arreter(processus)


if __name__ == "__main__":
    main()

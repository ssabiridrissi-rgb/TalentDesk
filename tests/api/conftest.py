"""Backend de test : une vraie base SQLite, une date fixe et un faux service IA sur un vrai port."""

import socket
import threading
import time

import pytest
import uvicorn
from fastapi.testclient import TestClient

from backend.dependances import lire_base, lire_jour
from backend.principal import app
from base.donnees_demo import MOT_DE_PASSE_DEMO
from tests.api import faux_ia
from tests.conftest import INSTALLATION

SECRET = "secret-de-test-avec-plus-de-32-caracteres"


@pytest.fixture(autouse=True)
def reglages(monkeypatch):
    monkeypatch.setenv("SECRET_JWT", SECRET)
    # Personne n'écoute sur ce port : sans la fixture `ia`, le service IA est en panne.
    monkeypatch.setenv("IA_URL", "http://127.0.0.1:1")
    monkeypatch.setenv("INTERFACE_URL", "http://localhost:5173")


@pytest.fixture
def api(base):
    """Client non connecté."""
    app.dependency_overrides[lire_base] = lambda: base
    app.dependency_overrides[lire_jour] = lambda: INSTALLATION
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture
def connecter(api):
    """Connecte un compte par la vraie route et renvoie un client à son nom."""

    def ouvrir(nom: str) -> TestClient:
        entree = {"email": f"{nom}@talentdesk.test", "mot_de_passe": MOT_DE_PASSE_DEMO}
        jeton = api.post("/api/auth/connexion", json=entree).json()["jeton"]
        return TestClient(app, headers={"Authorization": f"Bearer {jeton}"})

    return ouvrir


@pytest.fixture
def karim(connecter):
    return connecter("karim")


@pytest.fixture
def salma(connecter):
    return connecter("manager")


@pytest.fixture
def hind(connecter):
    return connecter("rh")


@pytest.fixture(scope="session")
def serveur_ia():
    """Lance le faux service IA dans un autre fil d'exécution."""
    with socket.socket() as prise:
        prise.bind(("127.0.0.1", 0))
        port = prise.getsockname()[1]
    serveur = uvicorn.Server(uvicorn.Config(faux_ia.app, host="127.0.0.1", port=port, log_level="error"))
    fil = threading.Thread(target=serveur.run, daemon=True)
    fil.start()
    while not serveur.started:
        time.sleep(0.01)
    yield f"http://127.0.0.1:{port}"
    serveur.should_exit = True
    fil.join()


@pytest.fixture
def ia(serveur_ia, monkeypatch):
    """Rend le service IA joignable, sans mémoire du test précédent."""
    faux_ia.remettre_a_zero()
    monkeypatch.setenv("IA_URL", serveur_ia)
    return faux_ia


def verifier_erreur(reponse, statut: int, code: str) -> str:
    """Contrôle une erreur au format du contrat et renvoie son message."""
    assert (reponse.status_code, reponse.json()["erreur"]["code"]) == (statut, code), reponse.text
    return reponse.json()["erreur"]["message"]

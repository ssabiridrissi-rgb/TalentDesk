"""Tests des routes du service IA, avec un graphe et un index temporaires."""

import asyncio
import time
from unittest.mock import AsyncMock

import jwt
import pytest
from fastapi.testclient import TestClient

from agent import service
from agent.schemas import ReponseIA
from api import principal, routes
from rag import catalogue

SECRET = "secret-reserve-aux-tests-0123456789"
FORMULAIRE = {
    "titre": "Politique de congés",
    "type_document": "politique",
    "categorie_personnel": "tous",
    "version": "3",
    "date_effet": "2026-12-01",
}


@pytest.fixture
def client(index, tmp_path, monkeypatch):
    """Démarre le vrai service, sans Ollama et sans toucher aux vraies données."""

    async def ne_rien_faire() -> None:
        """Remplace le préchauffage."""

    monkeypatch.setattr(service, "SECRET_JWT", SECRET)
    monkeypatch.setattr(principal, "SECRET_JWT", SECRET)
    monkeypatch.setattr(principal, "prechauffer", ne_rien_faire)
    monkeypatch.setattr(principal, "AGENT_ETAT_CHEMIN", tmp_path / "agent.db")
    monkeypatch.setattr(catalogue, "DOSSIER_IMPORTS", tmp_path / "imports")
    with TestClient(principal.app, raise_server_exceptions=False) as client:
        yield client


def entetes(role: str) -> dict:
    """Prépare l'en-tête d'un employé connecté."""
    contenu = {"sub": "1", "employe_id": 1, "role": role, "service_id": 1, "exp": time.time() + 60}
    return {"Authorization": f"Bearer {jwt.encode(contenu, SECRET, 'HS256')}"}


def test_sans_jeton_toutes_les_routes_refusent(client) -> None:
    corps = {"conversation_id": "a", "message": "Bonjour"}
    for reponse in (client.post("/ia/messages", json=corps), client.get("/ia/documents")):
        assert reponse.status_code == 403
        assert reponse.json()["erreur"]["code"] == "NON_AUTORISE"


@pytest.mark.parametrize("role", ["employe", "manager"])
def test_les_documents_sont_reserves_au_rh(client, role: str) -> None:
    assert client.get("/ia/documents", headers=entetes(role)).status_code == 403
    assert client.post("/ia/documents/reindexer", headers=entetes(role)).status_code == 403
    fichier = {"fichier": ("a.txt", b"1. Titre\nTexte.")}
    assert client.post("/ia/documents", headers=entetes(role), data=FORMULAIRE, files=fichier).status_code == 403


def test_un_message_vide_est_refuse(client) -> None:
    reponse = client.post("/ia/messages", json={"conversation_id": "a", "message": ""}, headers=entetes("employe"))
    assert reponse.status_code == 422
    assert reponse.json()["erreur"]["code"] == "REQUETE_INVALIDE"
    assert "message" in reponse.json()["erreur"]["message"]


def test_une_confirmation_inconnue_est_refusee(client) -> None:
    corps = {"conversation_id": "a", "confirmation_id": "x", "accepte": True}
    assert client.post("/ia/confirmations", json=corps, headers=entetes("employe")).status_code == 404


def test_un_message_a_le_format_du_contrat(client, monkeypatch) -> None:
    async def repondre(_graphe, identite, conversation_id: str, message: str) -> ReponseIA:
        await asyncio.sleep(0)
        texte = f"{identite.employe_id} {conversation_id} {message}"
        return ReponseIA(reponse=texte, sources=[], outils=[], confirmation=None)

    monkeypatch.setattr(service, "envoyer_message", repondre)
    reponse = client.post("/ia/messages", json={"conversation_id": "a", "message": "ok"}, headers=entetes("employe"))
    assert reponse.json() == {"reponse": "1 a ok", "sources": [], "outils": [], "confirmation": None}


def test_une_erreur_imprevue_ne_montre_aucun_detail(client, monkeypatch) -> None:
    async def planter(*_arguments) -> None:
        raise RuntimeError("detail secret")

    monkeypatch.setattr(service, "envoyer_message", planter)
    reponse = client.post("/ia/messages", json={"conversation_id": "a", "message": "ok"}, headers=entetes("employe"))
    assert reponse.status_code == 500
    assert "secret" not in reponse.text


def test_le_rh_importe_apres_confirmation(client) -> None:
    fichier = {"fichier": ("conges.txt", "1. Préavis\nLe préavis est de 20 jours.".encode())}
    reponse = client.post("/ia/documents", headers=entetes("rh"), data=FORMULAIRE, files=fichier)
    assert reponse.status_code == 409
    assert reponse.json()["erreur"]["code"] == "DOCUMENT_EXISTANT"

    accord = FORMULAIRE | {"remplacer": "true"}
    reponse = client.post("/ia/documents", headers=entetes("rh"), data=accord, files=fichier)
    assert reponse.status_code == 200
    assert reponse.json()["document"]["en_vigueur"]

    documents = client.get("/ia/documents", headers=entetes("rh")).json()["documents"]
    actifs = [d["version"] for d in documents if d["code"] == "POL-CONGES" and d["en_vigueur"]]
    assert actifs == [3]
    assert "chemin" not in documents[0]


def test_un_mauvais_fichier_est_refuse(client) -> None:
    formulaire = FORMULAIRE | {"titre": "Autre note"}
    fichier = {"fichier": ("a.exe", b"MZ")}
    reponse = client.post("/ia/documents", headers=entetes("rh"), data=formulaire, files=fichier)
    assert reponse.status_code == 422
    assert reponse.json()["erreur"]["code"] == "DOCUMENT_INVALIDE"


def test_la_sante_donne_les_trois_etats(client, monkeypatch) -> None:
    monkeypatch.setattr(routes, "decouvrir_outils", AsyncMock(return_value={}))
    monkeypatch.setattr(routes, "OLLAMA_URL", "http://127.0.0.1:9")
    etat = client.get("/ia/sante").json()
    assert etat["index"]["disponible"]
    assert etat["modele"]["disponible"] is False
    assert etat["mcp"]["disponible"] is False


def test_un_secret_trop_court_empeche_le_demarrage(monkeypatch) -> None:
    monkeypatch.setattr(principal, "SECRET_JWT", "a-remplacer")
    client = TestClient(principal.app)
    with pytest.raises(RuntimeError, match="32 caractères"):
        client.__enter__()

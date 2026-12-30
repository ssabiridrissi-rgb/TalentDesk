"""Serveur MCP lancé pour de vrai sur un port libre, puis appelé par un client MCP."""

import asyncio
import os
import socket
import subprocess
import sys
import time
from datetime import date, timedelta

import jwt
import pytest
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport
from sqlalchemy import select

from base.connexion import RACINE, Base
from base.creer_base import creer_base
from base.modeles import AppelMCP, Demande, Utilisateur
from tests.conftest import KARIM, NADIA

SECRET = "secret-de-test-" + "x" * 32
ATTESTATION = {"type": "attestation", "dates": [], "sous_type": "travail", "motif": "Location"}


@pytest.fixture(scope="module")
def serveur(tmp_path_factory):
    """Lance le serveur avec une base installée aujourd'hui."""
    chemin = tmp_path_factory.mktemp("mcp") / "mcp.db"
    base = Base(chemin)
    creer_base(base)
    with socket.socket() as prise:
        prise.bind(("127.0.0.1", 0))
        port = prise.getsockname()[1]
    lancement = f"import mcp_server.serveur as s; s.PORT = {port}; s.main()"
    environnement = os.environ | {"SECRET_JWT": SECRET, "BASE_CHEMIN": str(chemin), "PYTHONUTF8": "1"}
    processus = subprocess.Popen([sys.executable, "-c", lancement], cwd=RACINE, env=environnement)
    for _essai in range(100):
        with socket.socket() as prise:
            if prise.connect_ex(("127.0.0.1", port)) == 0:
                break
        time.sleep(0.2)
    yield f"http://127.0.0.1:{port}/mcp", base
    processus.terminate()
    processus.wait()


def signer(employe: int, secret: str = SECRET, duree: int = 60) -> str:
    return jwt.encode({"sub": str(employe), "employe_id": employe, "exp": time.time() + duree}, secret, "HS256")


def appeler(adresse: str, outil: str, parametres: dict, jeton: str, confirmation: str | None = None) -> dict:
    entetes = {"Authorization": f"Bearer {jeton}"}
    if confirmation:
        entetes["X-Confirmation-Id"] = confirmation

    async def executer() -> dict:
        async with Client(StreamableHttpTransport(adresse, headers=entetes)) as client:
            return (await client.call_tool(outil, parametres)).structured_content

    return asyncio.run(executer())


def lire(adresse: str, rubrique: str, employe: int = KARIM) -> list[dict]:
    reponse = appeler(adresse, "consulter_dossier_employe", {"rubrique": rubrique}, signer(employe))
    return reponse["donnees"]["elements"]


def test_les_outils_sont_decouverts(serveur):
    async def lister():
        async with Client(serveur[0]) as client:
            return await client.list_tools()

    outils = asyncio.run(lister())
    assert {outil.name for outil in outils} == {
        "consulter_dossier_employe",
        "rechercher_formations",
        "calculer_conges",
        "verifier_demande_rh",
        "creer_demande_rh",
    }
    for outil in outils:
        assert outil.description
        assert not {"employe_id", "role"} & outil.inputSchema["properties"].keys()


def test_chacun_lit_son_dossier(serveur):
    assert lire(serveur[0], "soldes") == [{"type_conge": "annuel", "solde": 12}]
    assert lire(serveur[0], "contrat", NADIA)[0]["salaire"] == 12000
    assert set(lire(serveur[0], "demandes")[0]) == {"numero", "type", "sous_type", "dates", "nombre_jours", "statut"}


@pytest.mark.parametrize(
    "jeton", ["a.b.c", "faux", signer(KARIM, "autre-secret-" + "y" * 32), signer(KARIM, duree=-10), signer(999)]
)
def test_jeton_refuse(serveur, jeton):
    reponse = appeler(serveur[0], "consulter_dossier_employe", {"rubrique": "contrat"}, jeton)
    assert reponse["erreur"]["code"] == "NON_AUTORISE"


def test_compte_desactive(serveur):
    adresse, base = serveur

    def activer(actif: bool) -> None:
        with base.ecrire() as session:
            session.scalar(select(Utilisateur).where(Utilisateur.employe_id == 14)).actif = actif

    activer(False)
    reponse = appeler(adresse, "consulter_dossier_employe", {"rubrique": "contrat"}, signer(14))
    activer(True)
    assert reponse["erreur"]["code"] == "NON_AUTORISE"


def test_calcul(serveur):
    lundi = date.today() + timedelta(days=60 - date.today().weekday())
    dates = {"date_debut": lundi.isoformat(), "date_fin": lundi.isoformat(), "type_conge": "sans_solde"}
    donnees = appeler(serveur[0], "calculer_conges", dates, signer(KARIM))["donnees"]
    assert (donnees["solde_actuel"], donnees["solde_restant"]) == (12, 12)
    inverse = {"date_debut": "2027-03-09", "date_fin": "2027-03-05", "type_conge": "annuel"}
    assert appeler(serveur[0], "calculer_conges", inverse, signer(KARIM))["erreur"]["code"] == "DATES_INVALIDES"


def test_verifier_ne_cree_rien(serveur):
    avant = len(lire(serveur[0], "demandes"))
    reponse = appeler(serveur[0], "verifier_demande_rh", ATTESTATION, signer(KARIM))
    assert reponse["donnees"] == {"nombre_jours": 0, "solde_restant": 12, "validateur": "Service RH", "anomalies": []}
    assert len(lire(serveur[0], "demandes")) == avant


def test_creation_seulement_apres_confirmation(serveur):
    adresse, base = serveur
    refus = appeler(adresse, "creer_demande_rh", ATTESTATION, signer(KARIM))
    assert refus["erreur"]["code"] == "CONFIRMATION_REQUISE"

    premiere = appeler(adresse, "creer_demande_rh", ATTESTATION, signer(KARIM), "oui-1")
    deuxieme = appeler(adresse, "creer_demande_rh", ATTESTATION, signer(KARIM), "oui-1")
    assert premiere == deuxieme
    assert premiere["donnees"]["statut"] == "en_attente"
    with base.lire() as session:
        demande = session.scalar(select(Demande).where(Demande.confirmation_id == "oui-1"))
        assert (demande.numero, demande.origine) == (premiere["donnees"]["numero"], "assistant")


def test_suivi_en_direct(serveur):
    adresse, base = serveur
    lire(adresse, "soldes", NADIA)
    appeler(adresse, "creer_demande_rh", ATTESTATION, signer(NADIA))
    with base.lire() as session:
        appels = session.scalars(select(AppelMCP).where(AppelMCP.employe_id == NADIA).order_by(AppelMCP.id)).all()
        resume = [(appel.outil, appel.detail, appel.code_erreur) for appel in appels[-2:]]
    assert resume == [
        ("consulter_dossier_employe", "soldes", None),
        ("creer_demande_rh", "attestation", "CONFIRMATION_REQUISE"),
    ]

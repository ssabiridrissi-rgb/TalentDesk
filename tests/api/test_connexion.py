"""Connexion, jeton et rôles."""

import time

import jwt
import pytest

from base.modeles import Utilisateur
from tests.api.conftest import SECRET, verifier_erreur
from tests.conftest import KARIM


def se_connecter(api, email="karim@talentdesk.test", mot_de_passe="TalentDesk2026"):
    return api.post("/api/auth/connexion", json={"email": email, "mot_de_passe": mot_de_passe})


def avec_jeton(api, contenu: dict, secret: str = SECRET):
    jeton = jwt.encode(contenu, secret, "HS256")
    return api.get("/api/moi", headers={"Authorization": f"Bearer {jeton}"})


def test_la_connexion_renvoie_l_utilisateur_et_un_jeton_au_format_du_contrat(api):
    reponse = se_connecter(api).json()
    assert reponse["utilisateur"] == {
        "employe_id": KARIM,
        "nom": "Karim Alaoui",
        "email": "karim@talentdesk.test",
        "role": "employe",
        "service": "Projets",
        "poste": "Chef de projet junior",
    }
    contenu = jwt.decode(reponse["jeton"], SECRET, algorithms=["HS256"])
    assert set(contenu) == {"sub", "employe_id", "role", "service_id", "exp"}
    assert (contenu["employe_id"], contenu["role"], contenu["service_id"]) == (KARIM, "employe", 1)


def test_l_adresse_ignore_les_majuscules_et_les_espaces(api):
    assert se_connecter(api, email="  Karim@TalentDesk.test ").status_code == 200


def test_mauvais_mot_de_passe_et_compte_inconnu_donnent_le_meme_message(api):
    faux = verifier_erreur(se_connecter(api, mot_de_passe="mauvais"), 401, "NON_CONNECTE")
    inconnu = verifier_erreur(se_connecter(api, email="personne@talentdesk.test"), 401, "NON_CONNECTE")
    assert faux == inconnu


def test_moi_renvoie_la_personne_du_jeton(karim):
    assert karim.get("/api/moi").json()["utilisateur"]["nom"] == "Karim Alaoui"


VALIDE = {"sub": "1", "employe_id": KARIM, "role": "employe", "service_id": 1}


def test_un_jeton_absent_faux_expire_ou_sans_date_est_refuse(api):
    verifier_erreur(api.get("/api/moi"), 401, "NON_CONNECTE")
    dans_une_heure = time.time() + 3600
    assert avec_jeton(api, {**VALIDE, "exp": dans_une_heure}).status_code == 200
    for contenu, secret in (
        ({**VALIDE, "exp": dans_une_heure}, "une-autre-cle-de-plus-de-32-caracteres"),
        ({**VALIDE, "exp": time.time() - 10}, SECRET),
        (VALIDE, SECRET),
        ({**VALIDE, "employe_id": "abc", "exp": dans_une_heure}, SECRET),
        ({**VALIDE, "employe_id": 999, "exp": dans_une_heure}, SECRET),
    ):
        verifier_erreur(avec_jeton(api, contenu, secret), 401, "NON_CONNECTE")


def test_un_compte_desactive_perd_l_acces_tout_de_suite(api, karim, base):
    with base.ecrire() as session:
        session.get_one(Utilisateur, KARIM).actif = False
    verifier_erreur(karim.get("/api/moi"), 401, "NON_CONNECTE")
    verifier_erreur(se_connecter(api), 401, "NON_CONNECTE")


def test_un_role_change_oblige_a_se_reconnecter(karim, base):
    # Le service IA et le serveur MCP lisent le rôle dans le jeton : un ancien jeton ne doit plus servir.
    with base.ecrire() as session:
        session.get_one(Utilisateur, KARIM).role = "rh"
    verifier_erreur(karim.get("/api/moi"), 401, "NON_CONNECTE")


ROUTES_RH = [
    ("GET", "/api/employes"),
    ("GET", "/api/employes/1"),
    ("PUT", "/api/employes/1"),
    ("GET", "/api/services"),
    ("GET", "/api/demandes/toutes"),
    ("POST", "/api/formations"),
    ("PUT", "/api/formations/1"),
    ("GET", "/api/utilisateurs"),
    ("POST", "/api/utilisateurs"),
    ("PUT", "/api/utilisateurs/1"),
    ("GET", "/api/journal"),
    ("GET", "/api/journal/statistiques"),
    ("GET", "/api/documents"),
    ("POST", "/api/documents"),
    ("POST", "/api/documents/reindexer"),
    ("GET", "/api/sante"),
]
ROUTES_MANAGER = [
    ("GET", "/api/equipe/demandes"),
    ("GET", "/api/equipe/calendrier"),
    ("POST", "/api/demandes/1/decision"),
]


@pytest.mark.parametrize(("methode", "chemin"), ROUTES_RH)
def test_les_routes_rh_sont_fermees_aux_employes_et_aux_managers(api, karim, salma, methode, chemin):
    verifier_erreur(karim.request(methode, chemin), 403, "NON_AUTORISE")
    verifier_erreur(salma.request(methode, chemin), 403, "NON_AUTORISE")
    verifier_erreur(api.request(methode, chemin), 401, "NON_CONNECTE")


@pytest.mark.parametrize(("methode", "chemin"), ROUTES_MANAGER)
def test_les_routes_d_equipe_sont_fermees_aux_employes(karim, methode, chemin):
    verifier_erreur(karim.request(methode, chemin), 403, "NON_AUTORISE")


def test_toutes_les_routes_demandent_un_jeton_sauf_deux(api):
    ouvertes = set()
    for chemin, methodes in api.get("/openapi.json").json()["paths"].items():
        for methode in methodes:
            reponse = api.request(methode, chemin.replace("{id}", "1").replace("{code}", "X"))
            if reponse.status_code != 401:
                ouvertes.add(chemin)
    assert ouvertes == {"/api/auth/connexion", "/api/attestations/{code}"}


def test_les_erreurs_gardent_le_format_du_contrat(api, karim, monkeypatch):
    message = verifier_erreur(api.post("/api/auth/connexion", json={"email": "a"}), 422, "REQUETE_INVALIDE")
    assert "mot_de_passe" in message
    verifier_erreur(api.get("/api/inconnue"), 404, "INTROUVABLE")

    def casser(*_):
        raise RuntimeError("détail secret")

    monkeypatch.setattr("backend.routes.connexion.decrire_utilisateur", casser)
    reponse = karim.get("/api/moi", headers={"Origin": "http://localhost:5173"})
    assert "secret" not in verifier_erreur(reponse, 500, "ERREUR_INTERNE")
    # Sans cet en-tête, le navigateur cacherait l'erreur et parlerait d'une panne de réseau.
    assert reponse.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_un_secret_trop_court_empeche_le_demarrage(monkeypatch):
    from fastapi.testclient import TestClient

    from backend.principal import app

    monkeypatch.setenv("SECRET_JWT", "a-remplacer")
    client = TestClient(app)
    with pytest.raises(RuntimeError, match="SECRET_JWT"):
        client.__enter__()

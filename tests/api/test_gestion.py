"""Gestion par le RH : dossiers, sessions et comptes."""

import pytest

from base.modeles import Employe, Service, Utilisateur
from tests.api.conftest import verifier_erreur
from tests.conftest import HIND, KARIM, SALMA

DOSSIER = {"poste": "Chef de projet", "service_id": 1, "type_contrat": "CDI", "salaire": 15000, "solde": 20}
SESSION = {
    "titre": "Sécurité incendie",
    "competence": "Sécurité",
    "date_debut": "2027-02-01",
    "date_fin": "2027-02-03",
    "modalite": "presentiel",
    "places": 10,
}
COMPTE = {
    "prenom": "Lina",
    "nom": "Sefrioui",
    "email": "Lina@talentdesk.test",
    "mot_de_passe": "motdepasse",
    "role": "employe",
    "service_id": 1,
    "poste": "Designer",
    "type_contrat": "CDI",
    "date_embauche": "2026-01-05",
    "salaire": 12000,
    "solde": 5,
}


def test_chercher_un_employe(hind):
    tous = hind.get("/api/employes").json()["employes"]
    assert len(tous) == 15
    trouves = hind.get("/api/employes", params={"recherche": "ALAOUI"}).json()["employes"]
    assert [(ligne["utilisateur"]["nom"], ligne["solde"], ligne["type_contrat"]) for ligne in trouves] == [
        ("Karim Alaoui", 12, "CDI")
    ]
    assert len(hind.get("/api/employes", params={"service_id": 2}).json()["employes"]) == 5


def test_le_rh_lit_et_modifie_un_dossier(hind):
    dossier = hind.get(f"/api/employes/{KARIM}").json()
    assert len(dossier["demandes"]) == 3
    assert dossier["actif"] is True
    modifie = hind.put(f"/api/employes/{KARIM}", json=DOSSIER).json()
    assert (modifie["contrat"]["poste"], modifie["contrat"]["salaire"]) == ("Chef de projet", 15000)
    assert modifie["soldes"][0]["solde"] == 20
    assert hind.get(f"/api/employes/{KARIM}").json() == modifie
    verifier_erreur(hind.get("/api/employes/99"), 404, "INTROUVABLE")


def test_un_dossier_incoherent_est_refuse(hind):
    chemin = f"/api/employes/{KARIM}"
    verifier_erreur(hind.put(chemin, json={**DOSSIER, "type_contrat": "CDD"}), 422, "REQUETE_INVALIDE")
    ancien = {**DOSSIER, "type_contrat": "CDD", "date_fin": "2010-01-01"}
    verifier_erreur(hind.put(chemin, json=ancien), 422, "DATES_INVALIDES")
    verifier_erreur(hind.put(chemin, json={**DOSSIER, "solde": -1}), 422, "REQUETE_INVALIDE")
    verifier_erreur(hind.put(chemin, json={**DOSSIER, "service_id": 9}), 404, "INTROUVABLE")
    cdd = {**DOSSIER, "type_contrat": "CDD", "date_fin": "2027-06-30"}
    assert hind.put(chemin, json=cdd).json()["contrat"]["date_fin"] == "2027-06-30"
    assert hind.put(chemin, json=DOSSIER).json()["contrat"]["date_fin"] is None


def test_un_rh_ne_modifie_ni_son_dossier_ni_son_compte(hind):
    verifier_erreur(hind.put(f"/api/employes/{HIND}", json={**DOSSIER, "service_id": 2}), 403, "NON_AUTORISE")
    verifier_erreur(hind.put(f"/api/utilisateurs/{HIND}", json={"actif": False}), 403, "NON_AUTORISE")
    verifier_erreur(hind.put(f"/api/utilisateurs/{HIND}", json={"role": "employe"}), 403, "NON_AUTORISE")
    assert hind.put(f"/api/utilisateurs/{HIND}", json={"mot_de_passe": "nouveau-mot"}).status_code == 200


def test_les_services_et_leur_manager(hind):
    services = hind.get("/api/services").json()["services"]
    assert services[0] == {"id": 1, "nom": "Projets", "manager": "Salma Bennani"}


def test_toutes_les_demandes(hind):
    assert len(hind.get("/api/demandes/toutes").json()["demandes"]) == 20
    filtre = {"statut": "en_attente", "type": "attestation"}
    attestations = hind.get("/api/demandes/toutes", params=filtre).json()["demandes"]
    assert [ligne["employe"]["nom"] for ligne in attestations] == ["Mehdi Chraibi"]


# --- Sessions ---


def test_ajouter_puis_modifier_une_session(hind, karim):
    reponse = hind.post("/api/formations", json=SESSION)
    session = reponse.json()["session"]
    assert reponse.status_code == 201
    assert (session["duree_jours"], session["places_restantes"]) == (3, 10)
    trouvees = karim.get("/api/formations", params={"competence": "incendie"}).json()["sessions"]
    assert [ligne["id"] for ligne in trouvees] == [session["id"]]
    chemin = f"/api/formations/{session['id']}"
    modifiee = hind.put(chemin, json={**SESSION, "date_fin": "2027-02-02"}).json()["session"]
    assert modifiee["duree_jours"] == 2


def test_une_session_doit_avoir_des_dates_a_venir_et_travaillees(hind):
    for debut, fin in (("2027-02-03", "2027-02-01"), ("2027-02-06", "2027-02-07"), ("2026-12-01", "2026-12-02")):
        refus = hind.post("/api/formations", json={**SESSION, "date_debut": debut, "date_fin": fin})
        verifier_erreur(refus, 422, "DATES_INVALIDES")


def test_une_session_deja_demandee_garde_ses_dates_et_ses_places(hind):
    session = next(s for s in hind.get("/api/formations").json()["sessions"] if s["id"] == 6)
    champs = {champ: session[champ] for champ in SESSION}
    assert hind.put("/api/formations/6", json={**champs, "titre": "Communiquer", "places": 5}).status_code == 200
    verifier_erreur(hind.put("/api/formations/6", json={**champs, "places": 1}), 422, "REQUETE_INVALIDE")
    decalee = {**champs, "date_debut": "2027-02-01", "date_fin": "2027-02-01"}
    verifier_erreur(hind.put("/api/formations/6", json=decalee), 422, "REQUETE_INVALIDE")


# --- Comptes ---


def test_creer_un_compte_utilisable(hind, api, base):
    reponse = hind.post("/api/utilisateurs", json=COMPTE)
    assert reponse.status_code == 201
    utilisateur = reponse.json()["utilisateur"]
    assert (utilisateur["email"], utilisateur["actif"]) == ("lina@talentdesk.test", True)
    assert "motdepasse" not in reponse.text
    assert "empreinte" not in reponse.text
    entree = {"email": "lina@talentdesk.test", "mot_de_passe": "motdepasse"}
    assert api.post("/api/auth/connexion", json=entree).status_code == 200
    verifier_erreur(hind.post("/api/utilisateurs", json=COMPTE), 409, "EMAIL_EXISTANT")
    with base.lire() as session:
        assert session.query(Employe).count() == 16


@pytest.mark.parametrize("faute", [{"email": "lina"}, {"mot_de_passe": "court"}, {"role": "chef"}, {"nom": " "}])
def test_un_compte_incomplet_est_refuse(hind, faute):
    verifier_erreur(hind.post("/api/utilisateurs", json={**COMPTE, **faute}), 422, "REQUETE_INVALIDE")


def test_desactiver_puis_changer_le_mot_de_passe(hind, karim, api):
    chemin = f"/api/utilisateurs/{KARIM}"
    assert hind.put(chemin, json={"actif": False}).json()["utilisateur"]["actif"] is False
    assert karim.get("/api/moi").status_code == 401
    hind.put(chemin, json={"actif": True, "mot_de_passe": "nouveau-mot"})
    entree = {"email": "karim@talentdesk.test", "mot_de_passe": "nouveau-mot"}
    assert api.post("/api/auth/connexion", json=entree).status_code == 200


def nom_du_manager(hind) -> str | None:
    return hind.get("/api/services").json()["services"][0]["manager"]


def test_les_demandes_d_un_manager_parti_passent_au_rh(hind):
    hind.put(f"/api/utilisateurs/{SALMA}", json={"actif": False})
    assert nom_du_manager(hind) is None
    recues = hind.get("/api/equipe/demandes", params={"statut": "en_attente"}).json()["demandes"]
    assert "Omar Idrissi" in [demande["employe"]["nom"] for demande in recues]
    hind.put(f"/api/utilisateurs/{SALMA}", json={"actif": True})
    assert nom_du_manager(hind) == "Salma Bennani"


def test_un_service_a_un_seul_manager(hind, base):
    verifier_erreur(hind.put(f"/api/utilisateurs/{KARIM}", json={"role": "manager"}), 422, "REQUETE_INVALIDE")
    with base.lire() as session:
        assert session.get_one(Utilisateur, KARIM).role == "employe"
    hind.put(f"/api/utilisateurs/{SALMA}", json={"role": "employe"})
    assert hind.put(f"/api/utilisateurs/{KARIM}", json={"role": "manager"}).status_code == 200
    with base.lire() as session:
        assert session.get_one(Service, 1).manager_id == KARIM


def test_un_manager_qui_change_de_service_quitte_son_equipe(hind, connecter):
    # Le service 3 a déjà Leila : Salma ne peut pas y arriver comme manager.
    vers_3 = {**DOSSIER, "service_id": 3}
    verifier_erreur(hind.put(f"/api/employes/{SALMA}", json=vers_3), 422, "REQUETE_INVALIDE")
    hind.put("/api/utilisateurs/11", json={"role": "employe"})
    assert hind.put(f"/api/employes/{SALMA}", json=vers_3).status_code == 200
    services = hind.get("/api/services").json()["services"]
    assert [service["manager"] for service in services] == [None, "Rachid Lahlou", "Salma Bennani"]

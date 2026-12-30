"""Espace manager : voir l'équipe, décider, et ne jamais voir les données confidentielles."""

import json

from base.modeles import Demande, Employe
from regles_rh.demandes import lire_solde
from tests.api.conftest import verifier_erreur
from tests.conftest import KARIM, OMAR

SEMAINE = {"type": "conge", "sous_type": "annuel", "dates": ["2027-04-05", "2027-04-09"]}


def a_decider(client) -> list[dict]:
    return client.get("/api/equipe/demandes", params={"statut": "en_attente"}).json()["demandes"]


def test_la_demande_de_karim_arrive_chez_salma_qui_la_valide(karim, salma, base):
    numero = karim.post("/api/demandes", json=SEMAINE).json()["demande"]["id"]
    recue = next(demande for demande in a_decider(salma) if demande["id"] == numero)
    assert recue["employe"] == {"id": KARIM, "nom": "Karim Alaoui", "service": "Projets"}

    decision = {"decision": "validee", "commentaire": "Bon repos"}
    decidee = salma.post(f"/api/demandes/{numero}/decision", json=decision).json()["demande"]
    assert (decidee["statut"], decidee["decision"]["commentaire"]) == ("validee", "Bon repos")
    with base.lire() as session:
        assert lire_solde(session, KARIM).jours == 7
    assert numero not in [demande["id"] for demande in a_decider(salma)]
    historique = salma.get("/api/equipe/demandes").json()["demandes"]
    assert numero in [demande["id"] for demande in historique]
    assert karim.get("/api/tableau-de-bord").json()["prochaines_absences"][-1]["id"] == numero


def test_chaque_validateur_voit_seulement_ses_demandes(connecter, salma, hind):
    assert {demande["employe"]["nom"] for demande in a_decider(salma)} == {"Omar Idrissi"}
    assert {demande["employe"]["nom"] for demande in a_decider(connecter("rachid"))} == {"Younes Kabbaj"}
    # Le RH traite les attestations, les managers et l'autre gestionnaire RH, jamais lui-même.
    noms = {demande["employe"]["nom"] for demande in a_decider(hind)}
    assert noms == {"Mehdi Chraibi", "Salma Bennani", "Imane Ziani"}


def test_un_manager_ne_decide_pas_pour_une_autre_equipe(connecter, salma, base):
    demande = a_decider(salma)[0]["id"]
    refus = connecter("rachid").post(f"/api/demandes/{demande}/decision", json={"decision": "validee"})
    verifier_erreur(refus, 403, "NON_AUTORISE")
    with base.lire() as session:
        assert session.get_one(Demande, demande).statut == "en_attente"


def test_un_refus_doit_etre_explique_et_une_decision_est_definitive(salma):
    chemin = f"/api/demandes/{a_decider(salma)[0]['id']}/decision"
    verifier_erreur(salma.post(chemin, json={"decision": "refusee", "commentaire": " "}), 422, "COMMENTAIRE_REQUIS")
    assert salma.post(chemin, json={"decision": "refusee", "commentaire": "Livraison"}).status_code == 200
    verifier_erreur(salma.post(chemin, json={"decision": "validee"}), 409, "DEMANDE_DEJA_TRAITEE")
    verifier_erreur(salma.post(chemin, json={"decision": "peut-etre"}), 422, "REQUETE_INVALIDE")


def test_les_collegues_deja_absents_sont_signales(connecter):
    # Kenza est absente ces jours-là, et Zineb demande un congé sur la même période.
    demande = next(ligne for ligne in a_decider(connecter("leila")) if ligne["employe"]["nom"] == "Zineb Ouazzani")
    assert [(absent["nom"], absent["type"], absent["statut"]) for absent in demande["absents"]] == [
        ("Kenza Amrani", "conge", "validee")
    ]


def test_le_teletravail_n_est_pas_une_absence(karim, connecter, salma):
    jour = karim.get("/api/demandes", params={"type": "teletravail"}).json()["demandes"][0]["dates"][0]
    conge = {"type": "conge", "sous_type": "annuel", "dates": [jour, jour]}
    numero = connecter("nadia").post("/api/demandes", json=conge).json()["demande"]["id"]
    assert next(demande for demande in a_decider(salma) if demande["id"] == numero)["absents"] == []


def test_le_manager_ne_recoit_aucune_donnee_confidentielle(salma, base):
    with base.lire() as session:
        salaires = {str(employe.contrat.salaire) for employe in session.query(Employe) if employe.service_id == 1}
    periode = {"date_debut": "2026-12-01", "date_fin": "2027-03-31"}
    for contenu in (
        salma.get("/api/equipe/demandes").json(),
        salma.get("/api/equipe/calendrier", params=periode).json(),
    ):
        texte = json.dumps(contenu)
        assert not any(mot in texte for mot in ("salaire", "contrat", "embauche", *salaires))


def test_le_calendrier_d_equipe(salma, hind):
    periode = {"date_debut": "2026-12-26", "date_fin": "2027-03-31"}
    calendrier = salma.get("/api/equipe/calendrier", params=periode).json()
    equipe = {employe["nom"]: employe["absences"] for employe in calendrier["employes"]}
    assert set(equipe) == {"Karim Alaoui", "Nadia Berrada", "Mehdi Chraibi", "Salma Bennani", "Omar Idrissi"}
    conge = next(absence for absence in equipe["Omar Idrissi"] if absence["type"] == "conge")
    assert (conge["statut"], len(conge["jours"])) == ("en_attente", 3)
    assert "2027-01-01" in [jour["date"] for jour in calendrier["feries"]]
    assert len(hind.get("/api/equipe/calendrier", params=periode).json()["employes"]) == 15
    verifier_erreur(salma.get("/api/equipe/calendrier"), 422, "REQUETE_INVALIDE")


def test_le_calendrier_coupe_les_absences_aux_bords_de_la_periode(salma):
    periode = {"date_debut": "2026-12-26", "date_fin": "2027-03-31"}
    absences = salma.get("/api/equipe/calendrier", params=periode).json()["employes"]
    jours = next(a["jours"] for e in absences if e["id"] == OMAR for a in e["absences"] if a["type"] == "conge")
    court = {"date_debut": jours[1], "date_fin": jours[1]}
    absences = salma.get("/api/equipe/calendrier", params=court).json()["employes"]
    assert [a["jours"] for e in absences if e["id"] == OMAR for a in e["absences"]] == [[jours[1]]]

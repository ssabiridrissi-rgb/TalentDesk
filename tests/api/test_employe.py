"""Ce que chaque personne voit et fait pour son propre dossier."""

import io

import pytest
from pypdf import PdfReader

from base.modeles import Demande, Employe
from regles_rh.demandes import Saisie, creer, decider, trouver_employe
from tests.api.conftest import verifier_erreur
from tests.conftest import HIND, INSTALLATION, KARIM, MEHDI, NADIA, OMAR, SALMA

SEMAINE = {"type": "conge", "sous_type": "annuel", "dates": ["2027-04-05", "2027-04-09"]}


def demandes_de(base, employe: int, **filtres) -> list[int]:
    with base.lire() as session:
        return [
            demande.id
            for demande in session.get_one(Employe, employe).demandes
            if all(getattr(demande, champ) == valeur for champ, valeur in filtres.items())
        ]


def test_le_dossier_montre_le_contrat_et_le_solde_disponible(connecter):
    dossier = connecter("omar").get("/api/dossier").json()
    contrat = dossier["contrat"]
    assert (contrat["type_contrat"], contrat["salaire"], contrat["manager"]) == ("CDD", 10000, "Salma Bennani")
    assert (contrat["service"], contrat["service_id"], contrat["anciennete_mois"]) == ("Projets", 1, 24)
    assert contrat["date_fin"] == "2027-06-24"
    # Omar a 8 jours, dont 3 dans une demande en attente.
    assert dossier["soldes"] == [{"type_conge": "annuel", "solde": 8, "en_attente": 3, "disponible": 5}]


def test_un_manager_n_est_pas_son_propre_manager(salma):
    assert salma.get("/api/dossier").json()["contrat"]["manager"] is None


def test_le_tableau_de_bord(connecter, karim, salma):
    tableau = karim.get("/api/tableau-de-bord").json()
    assert [absence["type"] for absence in tableau["prochaines_absences"]] == ["teletravail"]
    assert tableau["demandes_en_cours"] == []
    assert tableau["a_valider"] == 0
    omar = connecter("omar").get("/api/tableau-de-bord").json()
    assert len(omar["demandes_en_cours"]) == 2
    assert omar["prochaines_absences"] == []
    sara = connecter("sara").get("/api/tableau-de-bord").json()
    assert [formation["session"]["titre"] for formation in sara["formations"]] == ["Communication en équipe"]
    # Salma valide les deux demandes d'Omar, pas l'attestation de Mehdi ni son propre congé.
    assert salma.get("/api/tableau-de-bord").json()["a_valider"] == 2


def test_les_formations_se_filtrent(karim, connecter):
    toutes = karim.get("/api/formations").json()["sessions"]
    assert len(toutes) == 12
    python = karim.get("/api/formations", params={"competence": "python", "duree_max_jours": 2}).json()["sessions"]
    assert [session["titre"] for session in python] == ["Python pour débuter"]
    assert (python[0]["places"], python[0]["places_restantes"], python[0]["deja_demandee"]) == (6, 6, False)
    verifier_erreur(karim.get("/api/formations", params={"modalite": "lune"}), 422, "REQUETE_INVALIDE")
    sara = connecter("sara").get("/api/formations", params={"competence": "equipe"}).json()["sessions"]
    assert (sara[0]["deja_demandee"], sara[0]["places_restantes"]) == (True, 0)


def test_le_calendrier_donne_les_feries_et_les_absences_de_la_periode(karim):
    periode = {"date_debut": "2026-12-26", "date_fin": "2027-01-31"}
    calendrier = karim.get("/api/calendrier", params=periode).json()
    assert {"2027-01-01"} <= {jour["date"] for jour in calendrier["feries"]}
    assert all("2026-12-26" <= jour["date"] <= "2027-01-31" for jour in calendrier["feries"])
    assert [absence["type"] for absence in calendrier["absences"]] == ["teletravail"]
    assert karim.get("/api/calendrier").json()["feries"]
    envers = {"date_debut": "2027-02-01", "date_fin": "2027-01-01"}
    verifier_erreur(karim.get("/api/calendrier", params=envers), 422, "DATES_INVALIDES")


def test_les_demandes_vont_de_la_plus_recente_a_la_plus_ancienne(karim):
    demandes = karim.get("/api/demandes").json()["demandes"]
    assert len(demandes) == 3
    assert demandes == sorted(demandes, key=lambda demande: demande["creee_le"], reverse=True)
    conges = karim.get("/api/demandes", params={"type": "conge", "statut": "validee"}).json()["demandes"]
    assert [demande["type"] for demande in conges] == ["conge"]
    assert conges[0]["decision"]["validateur"] == "Salma Bennani"
    assert conges[0]["decision"]["commentaire"] == "Bonnes vacances !"
    assert conges[0]["annulable"] is False


def test_verifier_calcule_sans_rien_creer(karim, base):
    avant = len(demandes_de(base, KARIM))
    assert karim.post("/api/demandes/verifier", json=SEMAINE).json() == {
        "nombre_jours": 5,
        "solde_restant": 7,
        "validateur": "Salma Bennani (manager)",
        "anomalies": [],
    }
    assert len(demandes_de(base, KARIM)) == avant


def test_verifier_releve_toutes_les_anomalies(karim):
    saisie = {"type": "conge", "sous_type": "annuel", "dates": ["2026-12-28", "2027-01-29"]}
    anomalies = karim.post("/api/demandes/verifier", json=saisie).json()["anomalies"]
    assert {anomalie["code"] for anomalie in anomalies} == {
        "PREAVIS_NON_RESPECTE",
        "SOLDE_INSUFFISANT",
        "CHEVAUCHEMENT",
    }


def test_une_date_de_fin_avant_le_debut_est_refusee(karim):
    saisie = {**SEMAINE, "dates": ["2027-04-09", "2027-04-05"]}
    message = verifier_erreur(karim.post("/api/demandes/verifier", json=saisie), 422, "DATES_INVALIDES")
    assert message == "La date de fin est avant la date de début."


def test_creer_puis_annuler_une_demande(karim):
    reponse = karim.post("/api/demandes", json=SEMAINE)
    demande = reponse.json()["demande"]
    assert reponse.status_code == 201
    assert (demande["numero"], demande["statut"], demande["origine"]) == ("DEM-0021", "en_attente", "formulaire")
    assert (demande["dates"], demande["nombre_jours"], demande["annulable"]) == (SEMAINE["dates"], 5, True)
    # Format du contrat : pas de fractions de seconde.
    assert len(demande["creee_le"]) == len("2026-12-26T10:00:00")

    verifier_erreur(karim.post("/api/demandes", json=SEMAINE), 422, "CHEVAUCHEMENT")
    annulee = karim.post(f"/api/demandes/{demande['id']}/annuler").json()["demande"]
    assert (annulee["statut"], annulee["annulable"]) == ("annulee", False)
    verifier_erreur(karim.post(f"/api/demandes/{demande['id']}/annuler"), 409, "DEMANDE_DEJA_TRAITEE")


def test_s_inscrire_a_une_formation(connecter):
    nadia = connecter("nadia")
    demande = nadia.post("/api/demandes", json={"type": "formation", "session_id": 3}).json()["demande"]
    assert demande["session"] == {"id": 3, "titre": "Analyse de données avec Power BI"}
    complete = nadia.post("/api/demandes", json={"type": "formation", "session_id": 6})
    verifier_erreur(complete, 422, "SESSION_COMPLETE")
    verifier_erreur(nadia.post("/api/demandes", json={"type": "formation", "session_id": 99}), 404, "INTROUVABLE")


def test_les_demandes_d_un_collegue_restent_invisibles(karim, base):
    demande = demandes_de(base, OMAR, statut="en_attente")[0]
    verifier_erreur(karim.post(f"/api/demandes/{demande}/annuler"), 404, "INTROUVABLE")
    assert demande not in [ligne["id"] for ligne in karim.get("/api/demandes").json()["demandes"]]


@pytest.mark.parametrize("employe", [KARIM, SALMA, OMAR])
def test_annulable_dit_exactement_ce_que_le_serveur_accepte(connecter, base, employe):
    nom = {KARIM: "karim", SALMA: "manager", OMAR: "omar"}[employe]
    client = connecter(nom)
    for demande in client.get("/api/demandes").json()["demandes"]:
        acceptee = client.post(f"/api/demandes/{demande['id']}/annuler").status_code == 200
        assert demande["annulable"] is acceptee


# --- Attestation ---


def lire_pdf(reponse) -> str:
    assert reponse.headers["content-type"] == "application/pdf"
    return " ".join(PdfReader(io.BytesIO(reponse.content)).pages[0].extract_text().split())


def delivrer(base, employe: int, sous_type: str) -> int:
    with base.ecrire() as session:
        saisie = Saisie("attestation", sous_type=sous_type, motif="Banque")
        demande = creer(session, trouver_employe(session, employe), saisie, "formulaire", None, INSTALLATION)
        decider(session, trouver_employe(session, HIND), demande.id, "validee", "", INSTALLATION)
        return demande.id


def test_l_attestation_de_travail_ne_contient_jamais_le_salaire(karim, base):
    demande = demandes_de(base, KARIM, type="attestation")[0]
    texte = lire_pdf(karim.get(f"/api/demandes/{demande}/attestation.pdf"))
    code = karim.get("/api/demandes", params={"type": "attestation"}).json()["demandes"][0]["attestation"]["code"]
    assert "Karim Alaoui" in texte
    assert "Chef de projet junior" in texte
    assert code in texte
    assert "fictif" in texte.lower()
    assert "14 000" not in texte
    assert "14000" not in texte
    assert "dirhams" not in texte


def test_l_attestation_de_salaire_contient_le_salaire(connecter, base):
    demande = delivrer(base, NADIA, "salaire")
    texte = lire_pdf(connecter("nadia").get(f"/api/demandes/{demande}/attestation.pdf"))
    assert "12 000 dirhams" in texte


def test_l_attestation_est_remise_seulement_au_salarie_et_au_rh(karim, salma, hind, base):
    demande = delivrer(base, NADIA, "salaire")
    chemin = f"/api/demandes/{demande}/attestation.pdf"
    verifier_erreur(karim.get(chemin), 404, "INTROUVABLE")
    verifier_erreur(salma.get(chemin), 404, "INTROUVABLE")
    assert hind.get(chemin).status_code == 200


def test_pas_de_pdf_avant_la_validation(connecter, base):
    demande = demandes_de(base, MEHDI)[0]
    verifier_erreur(connecter("mehdi").get(f"/api/demandes/{demande}/attestation.pdf"), 404, "INTROUVABLE")


def test_n_importe_qui_peut_verifier_une_attestation(api, base):
    demande = delivrer(base, NADIA, "salaire")
    with base.lire() as session:
        code = session.get_one(Demande, demande).attestation.code
    reponse = api.get(f"/api/attestations/{code.lower()}").json()
    assert set(reponse) == {"valide", "type", "emise_le", "nom"}
    assert (reponse["valide"], reponse["type"], reponse["nom"]) == (True, "salaire", "Nadia Berrada")
    verifier_erreur(api.get("/api/attestations/INCONNU"), 404, "INTROUVABLE")

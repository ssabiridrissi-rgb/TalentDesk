"""Cycle de vie des demandes, avec une vraie base SQLite."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from sqlalchemy import func, select

from base.connexion import Base
from base.modeles import Demande, SessionFormation
from regles_rh.consultation import lire_formations, rechercher_formations
from regles_rh.demandes import Saisie, annuler, creer, decider, etudier, lire_solde, trouver_employe
from regles_rh.erreurs import ErreurRH
from tests.conftest import HIND, IMANE, INSTALLATION, KARIM, MEHDI, NADIA, OMAR, RACHID, SALMA

SEMAINE_KARIM = Saisie("conge", ["2027-04-05", "2027-04-09"], "annuel")


def faire(base: Base, employe: int, saisie: Saisie, confirmation: str | None = None) -> int:
    with base.ecrire() as session:
        demande = creer(
            session, trouver_employe(session, employe), saisie, "assistant", confirmation, aujourdhui=INSTALLATION
        )
        return demande.id


def trancher(base: Base, qui: int, demande: int, decision: str = "validee", commentaire: str = "", jour=INSTALLATION):
    with base.ecrire() as session:
        decider(session, trouver_employe(session, qui), demande, decision, commentaire, jour)


def solde(base: Base, employe: int) -> float:
    with base.lire() as session:
        return lire_solde(session, employe).jours


def compter(base: Base) -> int:
    with base.lire() as session:
        return session.scalar(select(func.count()).select_from(Demande))


def refuse(code: str):
    """Attend une ErreurRH avec ce code."""
    return pytest.raises(ErreurRH, check=lambda erreur: erreur.code == code)


# --- Scénarios du sujet ---


def test_scenario_karim(base):
    with base.lire() as session:
        etude = etudier(session, trouver_employe(session, KARIM), SEMAINE_KARIM, INSTALLATION)
    assert (len(etude.jours), etude.solde_restant, etude.anomalies) == (5, 7, [])
    assert etude.validateur == "Salma Bennani (manager)"

    numero = faire(base, KARIM, SEMAINE_KARIM)
    assert solde(base, KARIM) == 12  # retiré seulement à la validation
    trancher(base, SALMA, numero, commentaire="Bon repos")
    assert solde(base, KARIM) == 7


def test_scenario_nadia(base):
    with base.lire() as session:
        trouvees = rechercher_formations(
            session, "analyse de donnees", "distance", "2027-01-01", "2027-01-31", aujourdhui=INSTALLATION
        )
        titres = [formation.titre for formation in trouvees]
        premiere = trouvees[0].id
    assert titres == ["Analyse de données avec Power BI", "Analyse de données avec Excel"]
    faire(base, NADIA, Saisie("formation", session_id=premiere))
    with base.lire() as session:
        assert lire_formations(trouver_employe(session, NADIA))[0]["statut"] == "en_attente"
        assert session.get_one(SessionFormation, premiere).places_restantes == 3


def test_scenario_mehdi(base):
    with refuse("NON_ELIGIBLE"):
        faire(base, MEHDI, Saisie("teletravail", ["2027-01-19", "2027-01-20"]))
    faire(base, MEHDI, Saisie("conge", ["2027-01-22", "2027-01-22"], "annuel"))


# --- Création ---


def test_meme_confirmation_ne_cree_pas_deux_demandes(base):
    avant = compter(base)
    premiere = faire(base, KARIM, SEMAINE_KARIM, "abc")
    seconde = faire(base, KARIM, SEMAINE_KARIM, "abc")
    assert seconde == premiere
    assert compter(base) == avant + 1


def test_confirmation_d_un_collegue(base):
    faire(base, KARIM, SEMAINE_KARIM, "abc")
    with refuse("NON_AUTORISE"):
        faire(base, NADIA, SEMAINE_KARIM, "abc")


@pytest.mark.parametrize(
    ("employe", "saisie", "code"),
    [
        (KARIM, Saisie("conge", ["2027-04-01", "2027-04-30"], "annuel"), "SOLDE_INSUFFISANT"),
        (KARIM, Saisie("conge", ["2027-03-09", "2027-03-05"], "annuel"), "DATES_INVALIDES"),
        (KARIM, Saisie("conge", ["2027-04-10", "2027-04-11"], "annuel"), "DATES_INVALIDES"),
        (KARIM, Saisie("conge", ["2027-04-05", "2027-04-09"], "inconnu"), "DATES_INVALIDES"),
        (KARIM, Saisie("conge", [], "annuel"), "DATES_INVALIDES"),
        (KARIM, Saisie("conge", ["2026-12-28", "2026-12-28"], "annuel"), "PREAVIS_NON_RESPECTE"),
        (KARIM, Saisie("formation", session_id=6), "SESSION_COMPLETE"),
        (KARIM, Saisie("formation", session_id=99), "INTROUVABLE"),
        (KARIM, Saisie("attestation", sous_type="travail", motif="  "), "MOTIF_REQUIS"),
        (KARIM, Saisie("attestation", sous_type="autre", motif="Banque"), "INTROUVABLE"),
        (KARIM, Saisie("prime"), "INTROUVABLE"),
        (OMAR, Saisie("conge", ["2027-04-05", "2027-04-09"], "sans_solde", "Voyage"), "NON_ELIGIBLE"),
    ],
)
def test_demande_refusee_ne_cree_rien(base, employe, saisie, code):
    avant = compter(base)
    with refuse(code):
        faire(base, employe, saisie)
    assert compter(base) == avant


def test_chevauchement_puis_annulation(base):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    un_jour = Saisie("conge", ["2027-04-07", "2027-04-07"], "annuel")
    with refuse("CHEVAUCHEMENT") as erreur:
        faire(base, KARIM, un_jour)
    # L'employé sait quelle demande bloque ses dates.
    assert f"congé du 05/04/2027 au 09/04/2027 (DEM-00{numero})" in erreur.value.message
    with base.ecrire() as session:
        annuler(session, trouver_employe(session, KARIM), numero, INSTALLATION)
    faire(base, KARIM, un_jour)


def test_derniere_place_prise_une_seule_fois(base):
    """Deux employés demandent la dernière place en même temps."""
    with base.ecrire() as session:
        session.get_one(SessionFormation, 7).places = 1

    def inscrire(employe: int) -> str:
        try:
            faire(base, employe, Saisie("formation", session_id=7))
            return "créée"
        except ErreurRH as erreur:
            return erreur.code

    with ThreadPoolExecutor(4) as fils:
        resultats = sorted(fils.map(inscrire, [KARIM, NADIA, OMAR, SALMA]))
    assert resultats == ["SESSION_COMPLETE"] * 3 + ["créée"]


# --- Décision ---


@pytest.mark.parametrize("intrus", [KARIM, NADIA, RACHID, HIND])
def test_seul_le_manager_de_l_equipe_decide(base, intrus):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    with refuse("NON_AUTORISE"):
        trancher(base, intrus, numero)


def test_le_rh_traite_attestations_et_managers(base):
    attestation = faire(base, KARIM, Saisie("attestation", sous_type="travail", motif="Location"))
    conge = faire(base, SALMA, Saisie("conge", ["2027-04-12", "2027-04-12"], "annuel"))
    for numero in (attestation, conge):
        with refuse("NON_AUTORISE"):
            trancher(base, SALMA, numero)
        trancher(base, HIND, numero)
    with base.lire() as session:
        assert len(session.get_one(Demande, attestation).attestation.code) == 10


def test_un_rh_ne_valide_pas_sa_demande(base):
    numero = faire(base, HIND, Saisie("conge", ["2027-04-12", "2027-04-12"], "annuel"))
    with refuse("NON_AUTORISE"):
        trancher(base, HIND, numero)
    trancher(base, IMANE, numero)


def test_refus_avec_commentaire(base):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    with refuse("COMMENTAIRE_REQUIS"):
        trancher(base, SALMA, numero, "refusee", "  ")
    trancher(base, SALMA, numero, "refusee", "Livraison ce jour-là")
    assert solde(base, KARIM) == 12
    with refuse("DEMANDE_DEJA_TRAITEE"):
        trancher(base, SALMA, numero)


def test_demande_perimee(base):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    with refuse("DATES_INVALIDES"):
        trancher(base, SALMA, numero, jour=date(2027, 4, 6))
    trancher(base, SALMA, numero, "refusee", "Trop tard", date(2027, 4, 6))


def test_solde_controle_a_la_validation(base):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    with base.ecrire() as session:
        lire_solde(session, KARIM).jours = 4
    with refuse("SOLDE_INSUFFISANT"):
        trancher(base, SALMA, numero)
    assert solde(base, KARIM) == 4


# --- Annulation ---


def test_annulation_rend_les_jours(base):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    trancher(base, SALMA, numero)
    with base.ecrire() as session:
        annuler(session, trouver_employe(session, KARIM), numero, INSTALLATION)
    assert solde(base, KARIM) == 12
    with refuse("DEMANDE_DEJA_TRAITEE"), base.ecrire() as session:
        annuler(session, trouver_employe(session, KARIM), numero, INSTALLATION)


def test_annulation_impossible(base):
    numero = faire(base, KARIM, SEMAINE_KARIM)
    with refuse("INTROUVABLE"), base.ecrire() as session:
        annuler(session, trouver_employe(session, NADIA), numero, INSTALLATION)
    trancher(base, SALMA, numero)
    with refuse("NON_AUTORISE"), base.ecrire() as session:
        annuler(session, trouver_employe(session, KARIM), numero, date(2027, 4, 5))

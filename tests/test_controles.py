"""Règles RH seules, sans base."""

from datetime import date, timedelta

import pytest

from regles_rh.calendrier import lire_date, lister_jours, mois_complets
from regles_rh.controles import (
    Situation,
    controler_attestation,
    controler_conge,
    controler_debut,
    controler_formation,
    controler_teletravail,
)
from regles_rh.erreurs import ErreurRH

JOUR = date(2027, 3, 1)  # un lundi
FERIES = {"01-01", "05-01"}


def situation(**valeurs) -> Situation:
    defaut = {"type_contrat": "CDI", "date_embauche": date(2022, 1, 1), "solde": 12, "aujourdhui": JOUR}
    return Situation(**defaut | valeurs)


def jours(debut: date, nombre: int) -> list[date]:
    return lister_jours(debut, debut + timedelta(days=nombre - 1), FERIES)


def codes(problemes: list[dict]) -> list[str]:
    return [probleme["code"] for probleme in problemes]


def test_semaine_de_karim_compte_cinq_jours():
    assert len(lister_jours(date(2027, 4, 5), date(2027, 4, 9), FERIES)) == 5


def test_week_end_et_jour_ferie_ne_comptent_pas():
    # Du jeudi 29 avril au lundi 3 mai 2027 : le 1er mai tombe un samedi.
    assert len(lister_jours(date(2027, 4, 29), date(2027, 5, 3), FERIES)) == 3
    # Le vendredi 1er janvier 2027 est férié.
    assert len(lister_jours(date(2026, 12, 31), date(2027, 1, 4), FERIES)) == 2


@pytest.mark.parametrize(("debut", "fin"), [(date(2027, 3, 9), date(2027, 3, 5)), (date(2027, 1, 1), date(2030, 1, 1))])
def test_periode_impossible(debut, fin):
    with pytest.raises(ErreurRH) as erreur:
        lister_jours(debut, fin, FERIES)
    assert erreur.value.code == "DATES_INVALIDES"


@pytest.mark.parametrize("texte", ["", "5 avril", "2027-02-30"])
def test_date_illisible(texte):
    with pytest.raises(ErreurRH):
        lire_date(texte)


@pytest.mark.parametrize(
    ("embauche", "jour", "attendu"),
    [
        (date(2026, 1, 15), date(2026, 4, 14), 2),
        (date(2026, 1, 15), date(2026, 4, 15), 3),
        (date(2025, 12, 31), date(2026, 1, 1), 0),
    ],
)
def test_mois_complets(embauche, jour, attendu):
    assert mois_complets(embauche, jour) == attendu


# Le préavis change à partir de 5 jours décomptés. Chaque limite est testée des deux côtés.
@pytest.mark.parametrize(
    ("delai", "nombre", "attendu"),
    [
        (2, 1, ["PREAVIS_NON_RESPECTE"]),
        (3, 1, []),
        (14, 5, ["PREAVIS_NON_RESPECTE"]),
        (15, 5, []),
        (14, 4, []),
    ],
)
def test_preavis(delai, nombre, attendu):
    debut = JOUR + timedelta(days=delai)
    periode = [debut + timedelta(days=n) for n in range(nombre)]
    assert codes(controler_conge(situation(), "annuel", periode, "")) == attendu


def test_conge_exceptionnel_sans_preavis_mais_limite():
    assert controler_conge(situation(), "exceptionnel", jours(JOUR, 3), "") == []
    assert codes(controler_conge(situation(), "exceptionnel", jours(JOUR, 4), "")) == ["NON_ELIGIBLE"]


def test_solde_compte_les_demandes_en_attente():
    periode = jours(date(2027, 4, 5), 5)
    assert controler_conge(situation(solde=5), "annuel", periode, "") == []
    problemes = controler_conge(situation(solde=12, jours_en_attente=8), "annuel", periode, "")
    assert codes(problemes) == ["SOLDE_INSUFFISANT"]
    assert "reste 4 jours" in problemes[0]["message"]


def test_sans_solde_ne_regarde_pas_le_solde():
    assert controler_conge(situation(solde=0), "sans_solde", jours(date(2027, 4, 5), 5), "Voyage") == []


def test_sans_solde_montre_tous_les_problemes():
    employe = situation(type_contrat="CDD", date_embauche=date(2026, 10, 1))
    problemes = controler_conge(employe, "sans_solde", jours(date(2027, 4, 5), 60), "")
    assert codes(problemes) == ["NON_ELIGIBLE", "NON_ELIGIBLE", "NON_ELIGIBLE", "MOTIF_REQUIS"]


def test_chevauchement():
    pris = situation(jours_occupes={date(2027, 4, 7): "congé le 07/04/2027 (DEM-0021)"})
    assert codes(controler_conge(pris, "annuel", jours(date(2027, 4, 5), 5), "")) == ["CHEVAUCHEMENT"]


def test_date_passee():
    assert codes(controler_debut(JOUR - timedelta(days=1), situation())) == ["DATES_INVALIDES"]
    assert controler_debut(JOUR, situation()) == []


def test_teletravail_anciennete():
    recent = situation(date_embauche=date(2026, 12, 2))
    assert codes(controler_teletravail(recent, [date(2027, 3, 9)], FERIES)) == ["NON_ELIGIBLE"]
    assert controler_teletravail(situation(date_embauche=date(2026, 12, 1)), [date(2027, 3, 9)], FERIES) == []


def test_teletravail_deux_jours_par_semaine():
    mardi, mercredi, jeudi = date(2027, 3, 9), date(2027, 3, 10), date(2027, 3, 11)
    assert controler_teletravail(situation(), [mardi, mercredi], FERIES) == []
    assert codes(controler_teletravail(situation(), [mardi, mercredi, jeudi], FERIES)) == ["NON_ELIGIBLE"]
    deja = situation(jours_teletravail={mardi, mercredi}, jours_occupes=dict.fromkeys((mardi, mercredi), "télétravail"))
    assert codes(controler_teletravail(deja, [jeudi], FERIES)) == ["NON_ELIGIBLE"]
    assert controler_teletravail(deja, [date(2027, 3, 16)], FERIES) == []


def test_pas_de_teletravail_le_samedi():
    assert codes(controler_teletravail(situation(), [date(2027, 3, 13)], FERIES)) == ["DATES_INVALIDES"]


def controler_session(employe: Situation, debut: date = date(2027, 3, 8), places: int = 3) -> list[str]:
    return codes(controler_formation(employe, 1, "Python", debut, jours(debut, 2), places))


def test_formation():
    assert controler_session(situation()) == []
    assert controler_session(situation(date_embauche=date(2026, 9, 2))) == ["NON_ELIGIBLE"]
    assert controler_session(situation(), places=0) == ["SESSION_COMPLETE"]
    assert controler_session(situation(), debut=JOUR) == ["DATES_INVALIDES"]


def test_formation_deux_par_annee_civile():
    assert controler_session(situation(formations={8: 2027, 9: 2027})) == ["NON_ELIGIBLE"]
    assert controler_session(situation(formations={8: 2027, 9: 2026})) == []
    assert controler_session(situation(formations={1: 2026})) == ["NON_ELIGIBLE"]


def test_attestation_demande_un_motif():
    assert codes(controler_attestation("")) == ["MOTIF_REQUIS"]
    assert controler_attestation("Banque") == []

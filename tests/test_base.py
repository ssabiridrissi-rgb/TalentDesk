"""Création de la base et cohérence des données de démonstration."""

from datetime import date, timedelta

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

import base.donnees_demo as demo
from base.connexion import Base
from base.creer_base import creer_base, vider
from base.modeles import (
    STATUTS_ACTIFS,
    Demande,
    Employe,
    JourDemande,
    Service,
    SessionFormation,
    Solde,
    Utilisateur,
    Validation,
)
from base.mots_de_passe import creer_empreinte, verifier_mot_de_passe
from regles_rh.consultation import rechercher_formations
from regles_rh.demandes import peut_decider
from tests.conftest import INSTALLATION, KARIM, SALMA


def test_quantites_du_sujet(base):
    with base.lire() as session:

        def compter(table) -> int:
            return session.scalar(select(func.count()).select_from(table))

        assert [compter(table) for table in (Employe, Service, SessionFormation, Demande)] == [15, 3, 12, 20]
        managers = session.scalar(select(func.count()).where(Utilisateur.role == "manager"))
        assert managers == 3
        statuts = set(session.scalars(select(Demande.statut)))
        assert statuts == {"en_attente", "validee", "refusee", "annulee"}


def test_donnees_gardees_apres_redemarrage(base):
    with base.ecrire() as session:
        session.scalar(select(Solde).where(Solde.employe_id == KARIM)).jours = 9
    base.moteur.dispose()
    with Base(base.chemin).lire() as session:
        assert session.scalar(select(Solde).where(Solde.employe_id == KARIM)).jours == 9


def test_erreur_annule_toute_l_ecriture(base):
    def ecrire_puis_echouer() -> None:
        with base.ecrire() as session:
            session.scalar(select(Solde).where(Solde.employe_id == KARIM)).jours = 1
            session.flush()
            raise RuntimeError

    with pytest.raises(RuntimeError):
        ecrire_puis_echouer()
    with base.lire() as session:
        assert session.scalar(select(Solde).where(Solde.employe_id == KARIM)).jours == 12


def test_la_base_refuse_les_valeurs_impossibles(base):
    for changement in (
        lambda session: setattr(session.scalar(select(Solde)), "jours", -1),
        lambda session: setattr(session.get_one(Employe, KARIM), "service_id", 99),
        lambda session: setattr(session.get_one(Demande, 1), "statut", "inventé"),
    ):
        with pytest.raises(IntegrityError), base.ecrire() as session:
            changement(session)


def test_decisions_prises_par_la_bonne_personne(base):
    with base.lire() as session:
        for validation in session.scalars(select(Validation)):
            assert peut_decider(validation.validateur, validation.demande), validation.demande.numero


def test_vider_puis_recreer(base, monkeypatch):
    monkeypatch.setattr(demo, "creer_empreinte", lambda _mot: "test")
    vider(base)
    creer_base(base, INSTALLATION)
    with base.lire() as session:
        assert session.scalar(select(func.count()).select_from(Demande)) == 20


@pytest.mark.parametrize("decalage", range(0, 366, 13))
def test_donnees_valables_tous_les_jours_de_l_annee(tmp_path, monkeypatch, decalage):
    """La démonstration doit marcher quel que soit le jour d'installation."""
    monkeypatch.setattr(demo, "creer_empreinte", lambda _mot: "test")
    jour = INSTALLATION + timedelta(days=decalage)
    base = Base(tmp_path / "annee.db")
    creer_base(base, jour)
    with base.lire() as session:
        pris = select(Demande.employe_id, JourDemande.jour).join(JourDemande)
        actifs = session.execute(pris.where(Demande.statut.in_(STATUTS_ACTIFS))).all()
        assert len(actifs) == len(set(actifs)), "un employé a deux demandes le même jour"

        def chercher(texte: str, **criteres) -> list[str]:
            return [s.titre for s in rechercher_formations(session, texte, aujourdhui=jour, **criteres)]

        debut, fin = demo.dans_un_mois(jour, 1, 1), demo.dans_un_mois(jour, 2, 1) - timedelta(days=1)
        mois_prochain = {"date_debut": debut.isoformat(), "date_fin": fin.isoformat()}
        assert chercher("analyse données", modalite="distance", **mois_prochain) == [
            "Analyse de données avec Power BI",
            "Analyse de données avec Excel",
        ]
        assert chercher("python", modalite="distance", duree_max_jours=2) == ["Python pour débuter"]
        assert chercher("gestion de projet") == ["Gestion de projet agile"]
        assert session.get_one(SessionFormation, 6).places_restantes == 0


def test_mot_de_passe():
    empreinte = creer_empreinte("secret")
    assert "secret" not in empreinte
    assert empreinte != creer_empreinte("secret")
    assert verifier_mot_de_passe("secret", empreinte)
    assert not verifier_mot_de_passe("Secret", empreinte)


def test_manager_de_l_equipe_de_karim(base):
    with base.lire() as session:
        assert session.get_one(Employe, KARIM).service.manager_id == SALMA
        assert session.get_one(Employe, KARIM).contrat.date_embauche < date(2022, 1, 1)

"""Transforme les lignes de la base en objets de l'API. À appeler pendant que la session est ouverte."""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import schemas
from base.modeles import STATUTS_ACTIFS, Demande, Employe, JourDemande, JourFerie, SessionFormation
from regles_rh.calendrier import lister_jours
from regles_rh.consultation import decrire_contrat
from regles_rh.demandes import lire_situation, nommer_validateur, peut_decider, refuser_annulation

# Une personne en télétravail travaille : elle n'est pas comptée comme absente.
TYPES_ABSENCE = ("conge", "formation")


def decrire_utilisateur(employe: Employe) -> dict:
    """Identité de travail, avec l'état du compte. Le format de sortie garde `actif` seulement pour le RH."""
    return {
        "employe_id": employe.id,
        "nom": employe.nom_complet,
        "email": employe.utilisateur.email,
        "role": employe.utilisateur.role,
        "service": employe.service.nom,
        "poste": employe.poste,
        "actif": employe.utilisateur.actif,
    }


def decrire_employe(employe: Employe) -> dict:
    return {"id": employe.id, "nom": employe.nom_complet, "service": employe.service.nom}


def decrire_soldes(session: Session, employe: Employe, jour: date) -> list[dict]:
    """Ajoute à chaque solde les jours déjà demandés mais pas encore validés."""
    situation = lire_situation(session, employe, jour)
    soldes = []
    for solde in employe.soldes:
        en_attente = situation.jours_en_attente if solde.type_conge == "annuel" else 0
        soldes.append(
            {
                "type_conge": solde.type_conge,
                "solde": solde.jours,
                "en_attente": en_attente,
                "disponible": solde.jours - en_attente,
            }
        )
    return soldes


def decrire_dossier(session: Session, employe: Employe, jour: date) -> dict:
    """Contrat et soldes. Données confidentielles : pour l'employé lui-même ou le RH."""
    manager = employe.service.manager
    contrat = decrire_contrat(employe) | {
        "date_fin": employe.contrat.date_fin,
        "service_id": employe.service_id,
        "anciennete_mois": lire_situation(session, employe, jour).anciennete,
        "manager": manager.nom_complet if manager and manager.id != employe.id else None,
    }
    return {
        "utilisateur": decrire_utilisateur(employe),
        "contrat": contrat,
        "soldes": decrire_soldes(session, employe, jour),
        "actif": employe.utilisateur.actif,
    }


def decrire_demande(demande: Demande, jour: date) -> dict:
    champs = ("id", "numero", "type", "sous_type", "dates", "nombre_jours", "motif", "statut", "origine", "creee_le")
    vue = {champ: getattr(demande, champ) for champ in champs} | {
        "validateur": nommer_validateur(demande.employe, demande.type),
        "annulable": refuser_annulation(demande, jour) is None,
        "session": None,
        "decision": None,
        "attestation": None,
    }
    if demande.inscription:
        formation = demande.inscription.session
        vue["session"] = {"id": formation.id, "titre": formation.titre}
    if validation := demande.validation:
        vue["decision"] = {
            "decision": validation.decision,
            "commentaire": validation.commentaire,
            "validateur": validation.validateur.nom_complet,
            "decidee_le": validation.decidee_le,
        }
    if attestation := demande.attestation:
        vue["attestation"] = {"code": attestation.code, "emise_le": attestation.emise_le}
    return vue


def trouver_absents(session: Session, demande: Demande) -> list[dict]:
    """Cherche les collègues du même service absents au moins un jour de la demande."""
    requete = (
        select(Demande)
        .join(Employe, Demande.employe_id == Employe.id)
        .join(JourDemande)
        .where(
            Employe.service_id == demande.employe.service_id,
            Employe.id != demande.employe_id,
            Demande.type.in_(TYPES_ABSENCE),
            Demande.statut.in_(STATUTS_ACTIFS),
            JourDemande.jour.in_([jour.jour for jour in demande.jours]),
        )
        .distinct()
        .order_by(Demande.id)
    )
    return [
        {"nom": autre.employe.nom_complet, "type": autre.type, "statut": autre.statut, "dates": autre.dates}
        for autre in session.scalars(requete)
    ]


def decrire_demande_equipe(session: Session, demande: Demande, jour: date) -> dict:
    return decrire_demande(demande, jour) | {
        "employe": decrire_employe(demande.employe),
        "absents": trouver_absents(session, demande),
    }


def decrire_session(formation: SessionFormation, employe_id: int) -> dict:
    champs = schemas.SessionVue.model_fields.keys() - {"deja_demandee"}
    return {champ: getattr(formation, champ) for champ in champs} | {
        "deja_demandee": any(
            inscription.demande.employe_id == employe_id and inscription.demande.statut in STATUTS_ACTIFS
            for inscription in formation.inscriptions
        )
    }


def filtrer(demandes: list[Demande], statut: str | None = None, type_demande: str | None = None) -> list[Demande]:
    """Garde les demandes voulues, de la plus récente à la plus ancienne."""
    gardees = [d for d in demandes if statut in (None, d.statut) and type_demande in (None, d.type)]
    return sorted(gardees, key=lambda demande: (demande.creee_le, demande.id), reverse=True)


def lister_a_valider(session: Session, decideur: Employe) -> list[Demande]:
    """Renvoie les demandes que cette personne peut décider maintenant."""
    en_attente = session.scalars(select(Demande).where(Demande.statut == "en_attente"))
    return [demande for demande in en_attente if peut_decider(decideur, demande)]


def lister_feries(session: Session, debut: date, fin: date) -> list[dict]:
    """Écrit les jours fériés, enregistrés sans année, pour chaque année de la période."""
    # Refuse une période à l'envers ou de plus d'un an, avec le message commun.
    lister_jours(debut, fin, set())
    feries = session.scalars(select(JourFerie)).all()
    jours = [
        {"date": f"{annee}-{ferie.mois_jour}", "nom": ferie.nom}
        for annee in range(debut.year, fin.year + 1)
        for ferie in feries
    ]
    dans_la_periode = [ferie for ferie in jours if debut.isoformat() <= ferie["date"] <= fin.isoformat()]
    return sorted(dans_la_periode, key=lambda ferie: ferie["date"])

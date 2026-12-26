"""Lectures communes au serveur MCP et au backend, au format du contrat (partie 9, point P4)."""

import unicodedata
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from base.modeles import Demande, Employe, SessionFormation
from regles_rh.calendrier import lire_date


def simplifier(nombre: float) -> int | float:
    """Écrit 7 au lieu de 7.0 : le modèle de langage recopie les nombres tels quels."""
    return int(nombre) if nombre == int(nombre) else nombre


def normaliser(texte: str) -> str:
    """Retire les accents et les majuscules, pour que « donnees » trouve « Données »."""
    decompose = unicodedata.normalize("NFD", texte.lower())
    return "".join(lettre for lettre in decompose if unicodedata.category(lettre) != "Mn")


def dans_la_periode(debut: date, fin: date, date_debut: str | None, date_fin: str | None) -> bool:
    """Vérifie si un élément touche la période demandée."""
    apres = not date_debut or fin >= lire_date(date_debut)
    avant = not date_fin or debut <= lire_date(date_fin)
    return apres and avant


def decrire_contrat(employe: Employe) -> dict:
    """Données confidentielles : à montrer seulement à l'employé lui-même ou au RH."""
    return {
        "type_contrat": employe.contrat.type_contrat,
        "date_embauche": employe.contrat.date_embauche.isoformat(),
        "poste": employe.poste,
        "service": employe.service.nom,
        "salaire": employe.contrat.salaire,
    }


def decrire_soldes(employe: Employe) -> list[dict]:
    return [{"type_conge": solde.type_conge, "solde": simplifier(solde.jours)} for solde in employe.soldes]


def decrire_demande(demande: Demande) -> dict:
    return {
        "numero": demande.numero,
        "type": demande.type,
        "sous_type": demande.sous_type,
        "dates": demande.dates,
        "nombre_jours": demande.nombre_jours,
        "statut": demande.statut,
    }


def decrire_session(session: SessionFormation) -> dict:
    return {
        "id": session.id,
        "titre": session.titre,
        "date_debut": session.date_debut.isoformat(),
        "date_fin": session.date_fin.isoformat(),
        "duree_jours": session.duree_jours,
        "modalite": session.modalite,
        "places_restantes": session.places_restantes,
    }


def lire_demandes(employe: Employe, date_debut: str | None = None, date_fin: str | None = None) -> list[Demande]:
    """Renvoie les demandes d'un employé. Une attestation n'a pas de date : elle est toujours gardée."""
    return [
        demande
        for demande in employe.demandes
        if not (demande.date_debut and demande.date_fin)
        or dans_la_periode(demande.date_debut, demande.date_fin, date_debut, date_fin)
    ]


def lire_formations(employe: Employe, date_debut: str | None = None, date_fin: str | None = None) -> list[dict]:
    """Renvoie les formations demandées ou suivies par un employé."""
    formations = []
    for demande in lire_demandes(employe, date_debut, date_fin):
        if demande.inscription:
            description = decrire_session(demande.inscription.session)
            champs = ("titre", "date_debut", "date_fin")
            formations.append({champ: description[champ] for champ in champs} | {"statut": demande.statut})
    return formations


def rechercher_formations(
    session: Session,
    competence: str | None = None,
    modalite: str | None = None,
    date_debut: str | None = None,
    date_fin: str | None = None,
    duree_max_jours: int | None = None,
    aujourdhui: date | None = None,
) -> list[SessionFormation]:
    """Cherche les sessions pas encore commencées, de la plus proche à la plus lointaine."""
    requete = select(SessionFormation).where(SessionFormation.date_debut > (aujourdhui or date.today()))
    if modalite:
        requete = requete.where(SessionFormation.modalite == modalite)
    if duree_max_jours is not None:
        requete = requete.where(SessionFormation.duree_jours <= duree_max_jours)
    mots = normaliser(competence or "").split()
    return [
        formation
        for formation in session.scalars(requete.order_by(SessionFormation.date_debut, SessionFormation.id))
        if all(mot in normaliser(f"{formation.titre} {formation.competence}") for mot in mots)
        and dans_la_periode(formation.date_debut, formation.date_fin, date_debut, date_fin)
    ]

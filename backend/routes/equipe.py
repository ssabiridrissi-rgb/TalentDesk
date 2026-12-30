"""Espace des validateurs : le manager pour son équipe, le RH pour les attestations et les managers."""

from datetime import date

from fastapi import APIRouter
from sqlalchemy import select

from backend import schemas
from backend.dependances import BaseRH, Jour, Validateur
from backend.vues import decrire_demande, decrire_demande_equipe, filtrer, lister_a_valider, lister_feries
from base.modeles import STATUTS_ACTIFS, Demande, Employe, Service, Utilisateur, Validation
from regles_rh import demandes

routes = APIRouter(tags=["Manager et RH"])


@routes.get("/equipe/demandes")
def lister_demandes_equipe(
    identite: Validateur, base: BaseRH, jour: Jour, statut: schemas.Statut | None = None
) -> schemas.SortieDemandesEquipe:
    """Demandes que la personne connectée peut décider, et celles qu'elle a déjà décidées."""
    with base.lire() as session:
        decideur = demandes.trouver_employe(session, identite.employe_id)
        decidees = select(Demande).join(Validation).where(Validation.validateur_id == decideur.id)
        toutes = [*lister_a_valider(session, decideur), *session.scalars(decidees)]
        return schemas.SortieDemandesEquipe(
            demandes=[decrire_demande_equipe(session, demande, jour) for demande in filtrer(toutes, statut)]
        )


@routes.post("/demandes/{id}/decision")
def decider_demande(
    id: int, entree: schemas.EntreeDecision, identite: Validateur, base: BaseRH, jour: Jour
) -> schemas.SortieDemande:
    """Valide ou refuse une demande. Un refus demande un commentaire."""
    with base.ecrire() as session:
        decideur = demandes.trouver_employe(session, identite.employe_id)
        demande = demandes.decider(session, decideur, id, entree.decision, entree.commentaire, jour)
        return schemas.SortieDemande(demande=decrire_demande(demande, jour))


@routes.get("/equipe/calendrier")
def lire_calendrier_equipe(
    date_debut: date, date_fin: date, identite: Validateur, base: BaseRH
) -> schemas.CalendrierEquipe:
    """Absences de l'équipe pour un manager, de tous les employés pour le RH."""
    with base.lire() as session:
        feries = lister_feries(session, date_debut, date_fin)
        requete = select(Employe).join(Utilisateur).where(Utilisateur.actif).order_by(Employe.nom, Employe.prenom)
        if identite.role == "manager":
            requete = requete.join(Service, Employe.service_id == Service.id)
            requete = requete.where(Service.manager_id == identite.employe_id)
        lignes = []
        for employe in session.scalars(requete):
            absences = []
            for demande in employe.demandes:
                jours = [jour.jour for jour in demande.jours if date_debut <= jour.jour <= date_fin]
                if jours and demande.statut in STATUTS_ACTIFS:
                    absences.append({"type": demande.type, "statut": demande.statut, "jours": jours})
            lignes.append({"id": employe.id, "nom": employe.nom_complet, "absences": absences})
        return schemas.CalendrierEquipe(employes=lignes, feries=feries)

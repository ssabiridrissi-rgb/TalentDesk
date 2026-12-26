"""Espace de chaque employé : son dossier, ses demandes, le catalogue et ses attestations.

Aucune route ne reçoit d'identifiant d'employé : il vient toujours du jeton.
"""

from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Query, Response
from sqlalchemy import select

from backend import schemas
from backend.attestation import creer_pdf
from backend.dependances import BaseRH, Connecte, Jour
from backend.vues import (
    decrire_demande,
    decrire_dossier,
    decrire_session,
    decrire_soldes,
    filtrer,
    lister_a_valider,
    lister_feries,
)
from base.modeles import STATUTS_ACTIFS, Attestation
from regles_rh import consultation, demandes
from regles_rh.erreurs import ErreurRH

routes = APIRouter(tags=["Employé"])


@routes.get("/tableau-de-bord")
def lire_tableau_de_bord(identite: Connecte, base: BaseRH, jour: Jour) -> schemas.TableauDeBord:
    """Réunit tout l'écran d'accueil en un seul appel."""
    with base.lire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        a_venir = [
            demande
            for demande in filtrer(employe.demandes, "validee")
            if demande.type in ("conge", "teletravail") and demande.date_fin and demande.date_fin >= jour
        ]
        a_venir.sort(key=lambda demande: demande.dates)
        formations = [d for d in filtrer(employe.demandes, None, "formation") if d.statut in STATUTS_ACTIFS]
        return schemas.TableauDeBord(
            soldes=decrire_soldes(session, employe, jour),
            prochaines_absences=[decrire_demande(demande, jour) for demande in a_venir],
            demandes_en_cours=[decrire_demande(d, jour) for d in filtrer(employe.demandes, "en_attente")],
            formations=[decrire_demande(demande, jour) for demande in formations],
            a_valider=len(lister_a_valider(session, employe)),
        )


@routes.get("/dossier")
def lire_dossier(identite: Connecte, base: BaseRH, jour: Jour) -> schemas.Dossier:
    """Contrat et soldes de la personne connectée."""
    with base.lire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        return schemas.Dossier(**decrire_dossier(session, employe, jour))


@routes.get("/formations")
def chercher_formations(
    identite: Connecte,
    base: BaseRH,
    jour: Jour,
    competence: Annotated[str | None, Query(max_length=100)] = None,
    modalite: schemas.Modalite | None = None,
    date_debut: date | None = None,
    date_fin: date | None = None,
    duree_max_jours: Annotated[int | None, Query(ge=1)] = None,
) -> schemas.SortieSessions:
    """Cherche dans le catalogue, avec la même recherche que l'assistant."""
    with base.lire() as session:
        trouvees = consultation.rechercher_formations(
            session,
            competence,
            modalite,
            date_debut.isoformat() if date_debut else None,
            date_fin.isoformat() if date_fin else None,
            duree_max_jours,
            jour,
        )
        return schemas.SortieSessions(sessions=[decrire_session(s, identite.employe_id) for s in trouvees])


@routes.get("/calendrier")
def lire_calendrier(
    identite: Connecte, base: BaseRH, jour: Jour, date_debut: date | None = None, date_fin: date | None = None
) -> schemas.Calendrier:
    """Jours fériés et absences de la personne connectée. Sans dates : un an à partir du mois en cours."""
    un_an = timedelta(days=365)
    debut = date_debut or (date_fin - un_an if date_fin else jour.replace(day=1))
    fin = date_fin or debut + un_an
    with base.lire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        absences = [
            demande
            for demande in consultation.lire_demandes(employe, debut.isoformat(), fin.isoformat())
            if demande.date_debut and demande.statut in STATUTS_ACTIFS
        ]
        return schemas.Calendrier(
            feries=lister_feries(session, debut, fin),
            absences=[decrire_demande(demande, jour) for demande in absences],
        )


@routes.get("/demandes")
def lister_demandes(
    identite: Connecte,
    base: BaseRH,
    jour: Jour,
    statut: schemas.Statut | None = None,
    type: schemas.TypeDemande | None = None,
) -> schemas.SortieDemandes:
    """Demandes de la personne connectée, de la plus récente à la plus ancienne."""
    with base.lire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        return schemas.SortieDemandes(
            demandes=[decrire_demande(demande, jour) for demande in filtrer(employe.demandes, statut, type)]
        )


@routes.post("/demandes/verifier")
def verifier_demande(saisie: schemas.Saisie, identite: Connecte, base: BaseRH, jour: Jour) -> schemas.Verification:
    """Contrôle une demande sans la créer. Le simulateur d'absence l'appelle à chaque changement de date."""
    with base.lire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        etude = demandes.etudier(session, employe, demandes.Saisie(**saisie.model_dump()), jour)
        return schemas.Verification(
            nombre_jours=len(etude.jours),
            solde_restant=etude.solde_restant,
            validateur=etude.validateur,
            anomalies=etude.anomalies,
        )


@routes.post("/demandes", status_code=201)
def creer_demande(saisie: schemas.Saisie, identite: Connecte, base: BaseRH, jour: Jour) -> schemas.SortieDemande:
    """Crée une demande conforme. Les règles sont celles de l'assistant."""
    with base.ecrire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        contenu = demandes.Saisie(**saisie.model_dump())
        demande = demandes.creer(session, employe, contenu, "formulaire", aujourdhui=jour)
        return schemas.SortieDemande(demande=decrire_demande(demande, jour))


@routes.post("/demandes/{id}/annuler")
def annuler_demande(id: int, identite: Connecte, base: BaseRH, jour: Jour) -> schemas.SortieDemande:
    """Annule une demande de la personne connectée et rend les jours déjà retirés."""
    with base.ecrire() as session:
        employe = demandes.trouver_employe(session, identite.employe_id)
        demande = demandes.annuler(session, employe, id, jour)
        return schemas.SortieDemande(demande=decrire_demande(demande, jour))


@routes.get("/demandes/{id}/attestation.pdf", response_class=Response)
def telecharger_attestation(id: int, identite: Connecte, base: BaseRH) -> Response:
    """Produit le PDF, pour le salarié concerné ou le RH."""
    with base.lire() as session:
        demande = demandes.trouver_demande(session, id)
        autorise = demande.employe_id == identite.employe_id or identite.role == "rh"
        # Même code dans tous les cas : on ne révèle pas la demande d'un collègue.
        if not autorise or demande.attestation is None:
            raise ErreurRH("INTROUVABLE", "Cette attestation n'existe pas ou n'est pas encore validée.")
        contenu, nom = creer_pdf(demande), f"attestation-{demande.numero}.pdf"
    entetes = {"Content-Disposition": f'inline; filename="{nom}"'}
    return Response(contenu, media_type="application/pdf", headers=entetes)


@routes.get("/attestations/{code}", tags=["Public"])
def verifier_attestation(code: str, base: BaseRH) -> schemas.VerificationAttestation:
    """Confirme qu'une attestation est authentique, sans connexion. Le salaire n'est jamais montré."""
    with base.lire() as session:
        attestation = session.scalar(select(Attestation).where(Attestation.code == code.strip().upper()))
        if attestation is None:
            raise ErreurRH("INTROUVABLE", "Aucune attestation ne porte ce code.")
        demande = attestation.demande
        return schemas.VerificationAttestation(
            valide=demande.statut == "validee",
            type=demande.sous_type,
            emise_le=attestation.emise_le,
            nom=demande.employe.nom_complet,
        )

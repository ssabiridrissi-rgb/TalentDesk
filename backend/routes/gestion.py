"""Gestion par le RH : dossiers, sessions de formation et comptes."""

from datetime import date

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import schemas
from backend.dependances import BaseRH, GestionnaireRH, Identite, Jour
from backend.vues import (
    decrire_demande,
    decrire_demande_equipe,
    decrire_dossier,
    decrire_session,
    decrire_utilisateur,
    filtrer,
)
from base.modeles import (
    STATUTS_ACTIFS,
    Contrat,
    Demande,
    Employe,
    Service,
    SessionFormation,
    Solde,
    Utilisateur,
)
from base.mots_de_passe import creer_empreinte
from regles_rh import demandes
from regles_rh.calendrier import lister_jours
from regles_rh.consultation import normaliser
from regles_rh.erreurs import ErreurRH

routes = APIRouter(tags=["Gestion RH"])


# --- Contrôles ---


def refuser_soi_meme(identite: Identite, employe_id: int) -> None:
    """Personne ne change son propre salaire, son solde ou ses droits."""
    if identite.employe_id == employe_id:
        raise ErreurRH("NON_AUTORISE", "Un autre gestionnaire RH doit faire cette modification sur votre dossier.")


def trouver_service(session: Session, service_id: int) -> Service:
    service = session.get(Service, service_id)
    if service is None:
        raise ErreurRH("INTROUVABLE", "Ce service n'existe pas.")
    return service


def lire_fin_de_contrat(entree: schemas.EntreeDossier, embauche: date) -> date | None:
    """Un CDD a une date de fin après l'embauche. Un CDI n'en a pas."""
    if entree.type_contrat == "CDI":
        return None
    if entree.date_fin is None:
        raise ErreurRH("REQUETE_INVALIDE", "Un CDD demande une date de fin.")
    if entree.date_fin <= embauche:
        raise ErreurRH("DATES_INVALIDES", "La date de fin du contrat doit être après la date d'embauche.")
    return entree.date_fin


def ajuster_manager(session: Session, employe: Employe) -> None:
    """Garde un seul manager par service, après un changement de rôle, de service ou d'état du compte.

    Sans manager, les demandes d'un service vont au RH : aucune ne reste bloquée.
    """
    dirige = employe.utilisateur.role == "manager" and employe.utilisateur.actif
    for service in session.scalars(select(Service).where(Service.manager_id == employe.id)):
        if not dirige or service.id != employe.service_id:
            service.manager = None
    if dirige:
        actuel = employe.service.manager
        if actuel is not None and actuel.id != employe.id:
            message = f"Le service {employe.service.nom} a déjà un manager : {actuel.nom_complet}."
            raise ErreurRH("REQUETE_INVALIDE", message)
        employe.service.manager = employe
    session.flush()


# --- Dossiers ---


@routes.get("/employes")
def lister_employes(
    _identite: GestionnaireRH, base: BaseRH, recherche: str = "", service_id: int | None = None
) -> schemas.SortieEmployes:
    """Cherche par nom, poste ou adresse, sans tenir compte des accents."""
    mots = normaliser(recherche).split()
    with base.lire() as session:
        requete = select(Employe).order_by(Employe.nom, Employe.prenom)
        if service_id is not None:
            requete = requete.where(Employe.service_id == service_id)
        lignes = []
        for employe in session.scalars(requete):
            texte = normaliser(f"{employe.nom_complet} {employe.poste} {employe.utilisateur.email}")
            if all(mot in texte for mot in mots):
                lignes.append(
                    {
                        "utilisateur": decrire_utilisateur(employe),
                        "actif": employe.utilisateur.actif,
                        "type_contrat": employe.contrat.type_contrat,
                        "solde": demandes.lire_solde(session, employe.id).jours,
                    }
                )
        return schemas.SortieEmployes(employes=lignes)


def decrire_dossier_rh(session: Session, employe: Employe, jour: date) -> schemas.DossierRH:
    lignes = [decrire_demande(demande, jour) for demande in filtrer(employe.demandes)]
    return schemas.DossierRH(**decrire_dossier(session, employe, jour), demandes=lignes)


@routes.get("/employes/{id}")
def lire_employe(id: int, _identite: GestionnaireRH, base: BaseRH, jour: Jour) -> schemas.DossierRH:
    """Dossier complet d'un employé."""
    with base.lire() as session:
        return decrire_dossier_rh(session, demandes.trouver_employe(session, id), jour)


@routes.put("/employes/{id}")
def modifier_employe(
    id: int, entree: schemas.EntreeDossier, identite: GestionnaireRH, base: BaseRH, jour: Jour
) -> schemas.DossierRH:
    """Modifie le poste, le service, le contrat et le solde."""
    refuser_soi_meme(identite, id)
    with base.ecrire() as session:
        employe = demandes.trouver_employe(session, id)
        employe.contrat.date_fin = lire_fin_de_contrat(entree, employe.contrat.date_embauche)
        employe.contrat.type_contrat = entree.type_contrat
        employe.contrat.salaire = entree.salaire
        employe.poste = entree.poste
        employe.service = trouver_service(session, entree.service_id)
        demandes.lire_solde(session, id).jours = entree.solde
        session.flush()
        ajuster_manager(session, employe)
        return decrire_dossier_rh(session, employe, jour)


@routes.get("/services")
def lister_services(_identite: GestionnaireRH, base: BaseRH) -> schemas.SortieServices:
    """Services et leur manager."""
    with base.lire() as session:
        services = session.scalars(select(Service).order_by(Service.id))
        return schemas.SortieServices(
            services=[
                {"id": s.id, "nom": s.nom, "manager": s.manager.nom_complet if s.manager else None} for s in services
            ]
        )


@routes.get("/demandes/toutes")
def lister_toutes_les_demandes(
    _identite: GestionnaireRH,
    base: BaseRH,
    jour: Jour,
    statut: schemas.Statut | None = None,
    type: schemas.TypeDemande | None = None,
) -> schemas.SortieDemandesEquipe:
    """Suivi de toutes les demandes de l'entreprise."""
    with base.lire() as session:
        trouvees = filtrer(list(session.scalars(select(Demande))), statut, type)
        return schemas.SortieDemandesEquipe(
            demandes=[decrire_demande_equipe(session, demande, jour) for demande in trouvees]
        )


# --- Sessions de formation ---


def remplir_session(session: Session, formation: SessionFormation, entree: schemas.EntreeSession, jour: date) -> None:
    """Contrôle les nouvelles dates, calcule la durée et complète la session."""
    if (formation.date_debut, formation.date_fin) != (entree.date_debut, entree.date_fin):
        jours = lister_jours(entree.date_debut, entree.date_fin, demandes.lire_feries(session))
        if not jours or entree.date_debut <= jour:
            message = "La session doit commencer après aujourd'hui et contenir au moins un jour travaillé."
            raise ErreurRH("DATES_INVALIDES", message)
        formation.duree_jours = len(jours)
    for champ, valeur in entree.model_dump().items():
        setattr(formation, champ, valeur)


@routes.post("/formations", status_code=201)
def ajouter_formation(
    entree: schemas.EntreeSession, identite: GestionnaireRH, base: BaseRH, jour: Jour
) -> schemas.SortieSession:
    """Ajoute une session au catalogue. L'assistant la trouve aussitôt."""
    with base.ecrire() as session:
        formation = SessionFormation()
        remplir_session(session, formation, entree, jour)
        session.add(formation)
        session.flush()
        return schemas.SortieSession(session=decrire_session(formation, identite.employe_id))


@routes.put("/formations/{id}")
def modifier_formation(
    id: int, entree: schemas.EntreeSession, identite: GestionnaireRH, base: BaseRH, jour: Jour
) -> schemas.SortieSession:
    """Modifie une session, sans changer les dates déjà demandées par des employés."""
    with base.ecrire() as session:
        formation = demandes.trouver_session(session, id)
        prises = sum(inscription.demande.statut in STATUTS_ACTIFS for inscription in formation.inscriptions)
        dates = (entree.date_debut, entree.date_fin)
        if prises and dates != (formation.date_debut, formation.date_fin):
            raise ErreurRH("REQUETE_INVALIDE", "Des employés ont déjà demandé cette session : ses dates sont fixes.")
        if entree.places < prises:
            raise ErreurRH("REQUETE_INVALIDE", f"Places déjà prises : {prises}. Gardez au moins ce nombre.")
        remplir_session(session, formation, entree, jour)
        session.flush()
        return schemas.SortieSession(session=decrire_session(formation, identite.employe_id))


# --- Comptes ---


@routes.get("/utilisateurs")
def lister_utilisateurs(_identite: GestionnaireRH, base: BaseRH) -> schemas.SortieUtilisateurs:
    """Tous les comptes, même désactivés."""
    with base.lire() as session:
        employes = session.scalars(select(Employe).order_by(Employe.nom, Employe.prenom))
        return schemas.SortieUtilisateurs(utilisateurs=[decrire_utilisateur(employe) for employe in employes])


@routes.post("/utilisateurs", status_code=201)
def creer_utilisateur(
    entree: schemas.EntreeUtilisateur, _identite: GestionnaireRH, base: BaseRH
) -> schemas.SortieUtilisateur:
    """Crée un employé avec son contrat, son solde et son compte."""
    empreinte = creer_empreinte(entree.mot_de_passe)
    with base.ecrire() as session:
        # Une seule écriture se fait à la fois : personne ne peut prendre l'adresse entre ce contrôle et l'ajout.
        if session.scalar(select(Utilisateur).where(Utilisateur.email == entree.email)):
            raise ErreurRH("EMAIL_EXISTANT", "Un compte utilise déjà cette adresse.")
        employe = Employe(
            prenom=entree.prenom,
            nom=entree.nom,
            poste=entree.poste,
            service=trouver_service(session, entree.service_id),
            contrat=Contrat(
                type_contrat=entree.type_contrat,
                date_embauche=entree.date_embauche,
                date_fin=lire_fin_de_contrat(entree, entree.date_embauche),
                salaire=entree.salaire,
            ),
            soldes=[Solde(type_conge="annuel", jours=entree.solde)],
            utilisateur=Utilisateur(email=entree.email, empreinte=empreinte, role=entree.role, actif=True),
        )
        session.add(employe)
        session.flush()
        ajuster_manager(session, employe)
        return schemas.SortieUtilisateur(utilisateur=decrire_utilisateur(employe))


@routes.put("/utilisateurs/{id}")
def modifier_utilisateur(
    id: int, entree: schemas.ModificationUtilisateur, identite: GestionnaireRH, base: BaseRH
) -> schemas.SortieUtilisateur:
    """Change le rôle, active ou désactive un compte, ou donne un nouveau mot de passe."""
    if entree.role is not None or entree.actif is not None:
        refuser_soi_meme(identite, id)
    with base.ecrire() as session:
        employe = demandes.trouver_employe(session, id)
        compte = employe.utilisateur
        if entree.role is not None:
            compte.role = entree.role
        if entree.actif is not None:
            compte.actif = entree.actif
        if entree.mot_de_passe is not None:
            compte.empreinte = creer_empreinte(entree.mot_de_passe)
        session.flush()
        ajuster_manager(session, employe)
        return schemas.SortieUtilisateur(utilisateur=decrire_utilisateur(employe))

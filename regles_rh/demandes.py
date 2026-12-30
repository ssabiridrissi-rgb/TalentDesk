"""Cycle de vie d'une demande : contrôler, créer, annuler, décider.

Le serveur MCP et le backend appellent ces fonctions. Une demande faite dans le chat et une demande faite
avec un formulaire suivent donc exactement les mêmes règles.
"""

import secrets
from dataclasses import dataclass, field
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from base.modeles import (
    STATUTS_ACTIFS,
    Attestation,
    Demande,
    Employe,
    Inscription,
    JourDemande,
    JourFerie,
    SessionFormation,
    Solde,
    TypeConge,
    Validation,
)
from regles_rh.calendrier import lire_date, lister_jours
from regles_rh.controles import (
    Anomalie,
    Situation,
    controler_attestation,
    controler_conge,
    controler_debut,
    controler_formation,
    controler_teletravail,
)
from regles_rh.erreurs import ErreurRH

SERVICE_RH = "Service RH"

# Début, fin, jours décomptés et anomalies d'une saisie.
Periode = tuple[date | None, date | None, list[date], list[Anomalie]]


@dataclass
class Saisie:
    """Ce que l'employé demande, avant tout contrôle."""

    type: str
    dates: list[str] = field(default_factory=list)
    sous_type: str | None = None
    motif: str | None = None
    session_id: int | None = None


@dataclass
class Etude:
    """Résultat du contrôle d'une saisie."""

    debut: date | None
    fin: date | None
    jours: list[date]
    solde_restant: float
    validateur: str
    anomalies: list[Anomalie]


# --- Lecture ---


def trouver_employe(session: Session, employe_id: int) -> Employe:
    employe = session.get(Employe, employe_id)
    if employe is None:
        raise ErreurRH("INTROUVABLE", "Cet employé n'existe pas.")
    return employe


def trouver_session(session: Session, session_id: int | None) -> SessionFormation:
    formation = session.get(SessionFormation, session_id) if session_id is not None else None
    if formation is None:
        raise ErreurRH("INTROUVABLE", "Cette session de formation n'existe pas.")
    return formation


def lire_feries(session: Session) -> set[str]:
    return set(session.scalars(select(JourFerie.mois_jour)))


def lire_solde(session: Session, employe_id: int, type_conge: str = "annuel") -> Solde:
    solde = session.scalar(select(Solde).where(Solde.employe_id == employe_id, Solde.type_conge == type_conge))
    if solde is None:
        raise ErreurRH("INTROUVABLE", "Aucun solde de congé n'est enregistré pour cet employé.")
    return solde


def retire_du_solde(session: Session, demande_type: str, sous_type: str | None) -> bool:
    """Seul le congé annuel diminue le solde."""
    type_conge = session.get(TypeConge, sous_type) if demande_type == "conge" and sous_type else None
    return type_conge is not None and type_conge.retire_du_solde


def decrire_periode(demande: Demande) -> str:
    """Nomme une demande et ses dates : « congé du 05/04/2027 au 09/04/2027 (DEM-0021) »."""
    nom = {"conge": "congé", "teletravail": "télétravail"}.get(demande.type, demande.type)
    jours = sorted(jour.jour for jour in demande.jours)
    if not jours:
        return f"{nom} ({demande.numero})"
    debut, fin = (f"{jour:%d/%m/%Y}" for jour in (jours[0], jours[-1]))
    return f"{nom} {f'le {debut}' if debut == fin else f'du {debut} au {fin}'} ({demande.numero})"


def lire_situation(session: Session, employe: Employe, aujourdhui: date) -> Situation:
    """Réunit le contrat, le solde et les demandes actives d'un employé."""
    situation = Situation(
        type_contrat=employe.contrat.type_contrat,
        date_embauche=employe.contrat.date_embauche,
        solde=lire_solde(session, employe.id).jours,
        aujourdhui=aujourdhui,
    )
    actives = select(Demande).where(Demande.employe_id == employe.id, Demande.statut.in_(STATUTS_ACTIFS))
    for demande in session.scalars(actives):
        jours = {jour.jour for jour in demande.jours}
        situation.jours_occupes |= dict.fromkeys(jours, decrire_periode(demande))
        if demande.type == "teletravail":
            situation.jours_teletravail |= jours
        if demande.inscription:
            situation.formations[demande.inscription.session_id] = demande.inscription.session.date_debut.year
        if demande.statut == "en_attente" and retire_du_solde(session, demande.type, demande.sous_type):
            situation.jours_en_attente += demande.nombre_jours
    return situation


def nommer_validateur(employe: Employe, type_demande: str) -> str:
    """Le RH traite les attestations et les demandes des managers. Le manager traite le reste."""
    manager = employe.service.manager
    if type_demande == "attestation" or employe.utilisateur.role != "employe" or manager is None:
        return SERVICE_RH
    return f"{manager.nom_complet} (manager)"


def peut_decider(decideur: Employe, demande: Demande) -> bool:
    """Vérifie que cette personne est bien le validateur. Personne ne valide sa propre demande."""
    if decideur.id == demande.employe_id:
        return False
    if nommer_validateur(demande.employe, demande.type) == SERVICE_RH:
        return decideur.utilisateur.role == "rh"
    return demande.employe.service.manager_id == decideur.id


# --- Contrôle et création ---


def nettoyer(texte: str | None) -> str:
    return (texte or "").strip()


def etudier_conge(session: Session, situation: Situation, saisie: Saisie, feries: set[str]) -> Periode:
    """Contrôle un congé, du premier au dernier jour demandé."""
    if session.get(TypeConge, saisie.sous_type or "") is None or not saisie.dates:
        raise ErreurRH("DATES_INVALIDES", "Un congé demande un type, une date de début et une date de fin.")
    debut, fin = lire_date(saisie.dates[0]), lire_date(saisie.dates[-1])
    jours = lister_jours(debut, fin, feries)
    if not jours:
        raise ErreurRH("DATES_INVALIDES", "Cette période ne contient aucun jour travaillé.")
    anomalies = controler_debut(debut, situation)
    anomalies += controler_conge(situation, saisie.sous_type or "", jours, nettoyer(saisie.motif))
    return debut, fin, jours, anomalies


def etudier_teletravail(situation: Situation, saisie: Saisie, feries: set[str]) -> Periode:
    """Contrôle des jours de télétravail, qui ne se suivent pas toujours."""
    jours = sorted({lire_date(jour) for jour in saisie.dates})
    if not jours:
        raise ErreurRH("DATES_INVALIDES", "Le télétravail demande au moins un jour.")
    anomalies = controler_debut(jours[0], situation) + controler_teletravail(situation, jours, feries)
    return jours[0], jours[-1], jours, anomalies


def etudier_formation(session: Session, situation: Situation, saisie: Saisie, feries: set[str]) -> Periode:
    """Contrôle une inscription. Les dates sont celles de la session."""
    formation = trouver_session(session, saisie.session_id)
    debut, fin = formation.date_debut, formation.date_fin
    jours = lister_jours(debut, fin, feries)
    anomalies = controler_formation(situation, formation.id, formation.titre, debut, jours, formation.places_restantes)
    return debut, fin, jours, anomalies


def etudier_attestation(saisie: Saisie) -> Periode:
    """Contrôle une demande d'attestation, qui n'a pas de dates."""
    if saisie.sous_type not in ("travail", "salaire"):
        raise ErreurRH("INTROUVABLE", "Le type d'attestation est « travail » ou « salaire ».")
    return None, None, [], controler_attestation(nettoyer(saisie.motif))


def etudier(session: Session, employe: Employe, saisie: Saisie, aujourdhui: date | None = None) -> Etude:
    """Calcule le récapitulatif d'une demande et relève tout ce qui n'est pas conforme. Rien n'est créé."""
    situation = lire_situation(session, employe, aujourdhui or date.today())
    feries = lire_feries(session)
    if saisie.type == "conge":
        periode = etudier_conge(session, situation, saisie, feries)
    elif saisie.type == "teletravail":
        periode = etudier_teletravail(situation, saisie, feries)
    elif saisie.type == "formation":
        periode = etudier_formation(session, situation, saisie, feries)
    elif saisie.type == "attestation":
        periode = etudier_attestation(saisie)
    else:
        raise ErreurRH("INTROUVABLE", "Ce type de demande n'existe pas.")

    debut, fin, jours, anomalies = periode
    solde = situation.solde_disponible
    if retire_du_solde(session, saisie.type, saisie.sous_type):
        solde -= len(jours)
    return Etude(debut, fin, jours, solde, nommer_validateur(employe, saisie.type), anomalies)


def creer(
    session: Session,
    employe: Employe,
    saisie: Saisie,
    origine: str,
    confirmation_id: str | None = None,
    aujourdhui: date | None = None,
) -> Demande:
    """Crée une demande conforme. À appeler dans `base.ecrire()`, pour que le contrôle et la création se suivent."""
    if confirmation_id:
        deja_creee = session.scalar(select(Demande).where(Demande.confirmation_id == confirmation_id))
        if deja_creee:
            if deja_creee.employe_id != employe.id:
                raise ErreurRH("NON_AUTORISE", "Cette confirmation appartient à un autre employé.")
            return deja_creee

    etude = etudier(session, employe, saisie, aujourdhui)
    if etude.anomalies:
        raise ErreurRH(**etude.anomalies[0])
    inscription = None
    if saisie.type == "formation":
        inscription = Inscription(session_id=saisie.session_id)
    demande = Demande(
        employe=employe,
        type=saisie.type,
        sous_type=saisie.sous_type if saisie.type in ("conge", "attestation") else None,
        date_debut=etude.debut,
        date_fin=etude.fin,
        nombre_jours=len(etude.jours),
        motif=nettoyer(saisie.motif) or None,
        origine=origine,
        confirmation_id=confirmation_id,
        creee_le=datetime.now(),
        jours=[JourDemande(jour=jour) for jour in etude.jours],
        inscription=inscription,
    )
    session.add(demande)
    session.flush()
    return demande


# --- Annulation et décision ---


def trouver_demande(session: Session, demande_id: int) -> Demande:
    demande = session.get(Demande, demande_id)
    if demande is None:
        raise ErreurRH("INTROUVABLE", "Cette demande n'existe pas.")
    return demande


def refuser_annulation(demande: Demande, aujourdhui: date) -> ErreurRH | None:
    """Dit pourquoi une demande ne peut plus être annulée, ou None si c'est possible."""
    if demande.statut not in STATUTS_ACTIFS:
        return ErreurRH("DEMANDE_DEJA_TRAITEE", "Cette demande est déjà refusée ou annulée.")
    if demande.statut == "validee":
        if demande.type == "attestation":
            return ErreurRH("NON_AUTORISE", "Cette attestation est déjà délivrée. Contactez le service RH.")
        if demande.date_debut and demande.date_debut <= aujourdhui:
            return ErreurRH("NON_AUTORISE", "La période a déjà commencé. Contactez le service RH.")
    return None


def annuler(session: Session, employe: Employe, demande_id: int, aujourdhui: date | None = None) -> Demande:
    """Annule une demande de l'employé et rend les jours déjà retirés du solde."""
    aujourdhui = aujourdhui or date.today()
    demande = trouver_demande(session, demande_id)
    if demande.employe_id != employe.id:
        # Même message que pour un numéro inconnu : on ne révèle pas la demande d'un collègue.
        raise ErreurRH("INTROUVABLE", "Cette demande n'existe pas.")
    refus = refuser_annulation(demande, aujourdhui)
    if refus:
        raise refus
    if demande.statut == "validee":
        if retire_du_solde(session, demande.type, demande.sous_type):
            lire_solde(session, employe.id).jours += demande.nombre_jours
    demande.statut = "annulee"
    return demande


def appliquer_validation(session: Session, demande: Demande, aujourdhui: date) -> None:
    """Retire les jours du solde ou délivre l'attestation. Refuse si la demande n'est plus possible."""
    if demande.date_debut and demande.date_debut < aujourdhui:
        raise ErreurRH("DATES_INVALIDES", "La date de début est passée. Cette demande ne peut plus être validée.")
    if retire_du_solde(session, demande.type, demande.sous_type):
        solde = lire_solde(session, demande.employe_id)
        if solde.jours < demande.nombre_jours:
            message = f"La demande compte {demande.nombre_jours} jours, mais le solde est de {solde.jours:g} jours."
            raise ErreurRH("SOLDE_INSUFFISANT", message)
        solde.jours -= demande.nombre_jours
    if demande.type == "attestation":
        demande.attestation = Attestation(code=secrets.token_hex(5).upper(), emise_le=datetime.now())


def decider(
    session: Session,
    decideur: Employe,
    demande_id: int,
    decision: str,
    commentaire: str = "",
    aujourdhui: date | None = None,
) -> Demande:
    """Valide ou refuse une demande. Le solde est contrôlé une deuxième fois, puis diminué."""
    demande = trouver_demande(session, demande_id)
    commentaire = commentaire.strip()
    if not peut_decider(decideur, demande):
        raise ErreurRH("NON_AUTORISE", "Vous n'êtes pas le validateur de cette demande.")
    if demande.statut != "en_attente":
        raise ErreurRH("DEMANDE_DEJA_TRAITEE", "Cette demande n'est plus en attente.")
    if decision not in ("validee", "refusee"):
        raise ErreurRH("REQUETE_INVALIDE", "La décision est « validee » ou « refusee ».")
    if decision == "refusee" and not commentaire:
        raise ErreurRH("COMMENTAIRE_REQUIS", "Un refus doit être expliqué par un commentaire.")

    if decision == "validee":
        appliquer_validation(session, demande, aujourdhui or date.today())
    demande.statut = decision
    demande.validation = Validation(
        validateur=decideur, decision=decision, commentaire=commentaire, decidee_le=datetime.now()
    )
    session.flush()
    return demande

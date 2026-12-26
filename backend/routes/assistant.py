"""Relais entre l'interface et l'agent. Le backend garde l'historique et le journal des outils utilisés.

Rien n'est enregistré avant la réponse du service IA. Aucune session de base ne reste ouverte pendant l'attente,
qui peut durer 100 secondes.
"""

import time
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import client_ia, schemas
from backend.dependances import BaseRH, Connecte, Identite
from base.modeles import AppelMCP, Conversation, JournalAgent, Message
from regles_rh.erreurs import ErreurRH

routes = APIRouter(tags=["Assistant"])

TITRE_MAX = 60
ACTIVITE_MAX = 50
OUTIL_CREATION = "creer_demande_rh"
# Début d'un refus écrit dans le chat, au lieu d'un clic sur « Annuler ».
MOTS_DE_REFUS = ("non", "annule")


# --- Historique ---


def trouver_conversation(session: Session, identite: Identite, conversation_id: str) -> Conversation:
    """Renvoie une conversation de la personne connectée. Celle d'un collègue est introuvable."""
    conversation = session.get(Conversation, conversation_id)
    if conversation is None or conversation.employe_id != identite.employe_id:
        raise ErreurRH("INTROUVABLE", "Cette conversation n'existe pas.")
    return conversation


def ouvrir_conversation(session: Session, identite: Identite, conversation_id: str, message: str, moment: datetime):
    """Crée une conversation, avec le début de la première phrase comme titre."""
    titre = " ".join(message.split())
    if len(titre) > TITRE_MAX:
        titre = titre[: TITRE_MAX - 1].rstrip() + "…"
    session.add(
        Conversation(
            id=conversation_id, employe_id=identite.employe_id, titre=titre, creee_le=moment, modifiee_le=moment
        )
    )
    session.flush()


def trouver_en_attente(conversation: Conversation) -> Message | None:
    """Renvoie le message qui attend encore un « oui » ou un « non »."""
    en_attente = [message for message in conversation.messages if message.confirmation_etat == "en_attente"]
    return en_attente[-1] if en_attente else None


def lire_outils_deja_notes(conversation: Conversation) -> list[dict]:
    """Réunit les outils notés depuis la dernière question.

    Après un « oui », le service IA renvoie aussi les outils d'avant la pause. Si plusieurs demandes se confirment
    l'une après l'autre, ces outils sont répartis sur plusieurs messages.
    """
    dernier, *precedents = [m for m in reversed(conversation.messages) if m.auteur == "assistant"]
    outils = list(dernier.outils)
    for message in precedents:
        if message.confirmation_etat not in ("acceptee", "refusee"):
            break
        outils = [*message.outils, *outils]
    return outils


def enregistrer_reponse(
    session: Session, conversation: Conversation, reponse: dict, outils: list[dict], duree_ms: int | None
) -> schemas.SortieMessage:
    """Garde la réponse de l'assistant et note chaque nouvel outil dans le journal."""
    maintenant = datetime.now()
    message = Message(
        conversation_id=conversation.id,
        auteur="assistant",
        texte=reponse["reponse"],
        sources=reponse["sources"],
        outils=outils,
        confirmation=reponse["confirmation"],
        confirmation_etat="en_attente" if reponse["confirmation"] else None,
        duree_ms=duree_ms,
        cree_le=maintenant,
    )
    session.add(message)
    session.add_all(
        JournalAgent(
            employe_id=conversation.employe_id,
            conversation_id=conversation.id,
            outil=outil["nom"],
            parametres=outil["parametres"],
            resultat=outil["resultat"],
            succes=outil["succes"],
            cree_le=maintenant,
        )
        for outil in outils
    )
    conversation.modifiee_le = maintenant
    session.flush()
    return schemas.SortieMessage(conversation_id=conversation.id, message=decrire_message(message))


def decrire_message(message: Message) -> dict:
    return {champ: getattr(message, champ) for champ in schemas.MessageVue.model_fields}


@routes.get("/conversations")
def lister_conversations(identite: Connecte, base: BaseRH) -> schemas.SortieConversations:
    """Conversations de la personne connectée, la dernière utilisée en premier."""
    with base.lire() as session:
        requete = select(Conversation).where(Conversation.employe_id == identite.employe_id)
        conversations = session.scalars(requete.order_by(Conversation.modifiee_le.desc()))
        return schemas.SortieConversations(
            conversations=[{"id": c.id, "titre": c.titre, "modifiee_le": c.modifiee_le} for c in conversations]
        )


@routes.get("/conversations/{id}")
def lire_conversation(id: str, identite: Connecte, base: BaseRH) -> schemas.ConversationVue:
    """Tous les messages d'une conversation."""
    with base.lire() as session:
        conversation = trouver_conversation(session, identite, id)
        messages = [decrire_message(message) for message in conversation.messages]
        return schemas.ConversationVue(id=conversation.id, titre=conversation.titre, messages=messages)


# --- Échanges avec l'agent ---


@routes.post("/assistant/messages")
def envoyer_message(entree: schemas.EntreeMessage, identite: Connecte, base: BaseRH) -> schemas.SortieMessage:
    """Transmet une phrase à l'agent. La réponse prend 20 à 100 secondes avec le modèle local."""
    if entree.conversation_id is not None:
        with base.lire() as session:
            trouver_conversation(session, identite, entree.conversation_id)
    conversation_id = entree.conversation_id or uuid.uuid4().hex

    envoye_le, debut = datetime.now(), time.perf_counter()
    corps = {"conversation_id": conversation_id, "message": entree.message}
    reponse = client_ia.appeler("POST", "/ia/messages", identite.jeton, json=corps)
    duree_ms: int | None = round((time.perf_counter() - debut) * 1000)

    with base.ecrire() as session:
        if entree.conversation_id is None:
            ouvrir_conversation(session, identite, conversation_id, entree.message, envoye_le)
        conversation = trouver_conversation(session, identite, conversation_id)
        outils = reponse["outils"]
        if en_attente := trouver_en_attente(conversation):
            etat, outils = comprendre_reprise(conversation, entree.message, outils)
            en_attente.confirmation_etat = etat
            if etat != "remplacee":
                # Le modèle n'a pas été utilisé : cette durée fausserait les statistiques.
                duree_ms = None
        session.add(Message(conversation_id=conversation_id, auteur="employe", texte=entree.message, cree_le=envoye_le))
        session.flush()
        return enregistrer_reponse(session, conversation, reponse, outils, duree_ms)


def comprendre_reprise(conversation: Conversation, texte: str, outils: list[dict]) -> tuple[str, list[dict]]:
    """Déduit ce qu'est devenue la demande en attente quand l'employé écrit au lieu de cliquer.

    C'est le service IA qui décide si la phrase est un « oui ». On le voit ici aux outils : il renvoie ceux d'avant
    la pause, suivis de la création.
    """
    deja_notes = lire_outils_deja_notes(conversation)
    if outils[: len(deja_notes)] == deja_notes:
        nouveaux = outils[len(deja_notes) :]
        if [outil["nom"] for outil in nouveaux] == [OUTIL_CREATION]:
            return "acceptee", nouveaux
        if not nouveaux and texte.lower().startswith(MOTS_DE_REFUS):
            return "refusee", []
    return "remplacee", outils


@routes.post("/assistant/confirmations")
def confirmer(entree: schemas.EntreeConfirmation, identite: Connecte, base: BaseRH) -> schemas.SortieMessage:
    """Transmet le clic sur « Confirmer » ou « Annuler ». Sans ce « oui », l'agent ne crée rien."""
    with base.lire() as session:
        en_attente = trouver_en_attente(trouver_conversation(session, identite, entree.conversation_id))
        if en_attente is None or en_attente.confirmation["id"] != entree.confirmation_id:
            raise ErreurRH("INTROUVABLE", "Cette confirmation n'est plus en attente.")
        message_id = en_attente.id

    try:
        reponse = client_ia.appeler("POST", "/ia/confirmations", identite.jeton, json=entree.model_dump())
    except ErreurRH as erreur:
        if erreur.code == "INTROUVABLE":
            # L'agent a oublié cette demande : les boutons ne doivent plus s'afficher.
            with base.ecrire() as session:
                perdu = session.get_one(Message, message_id)
                if perdu.confirmation_etat == "en_attente":
                    perdu.confirmation_etat = "remplacee"
        raise

    with base.ecrire() as session:
        conversation = trouver_conversation(session, identite, entree.conversation_id)
        outils = reponse["outils"][len(lire_outils_deja_notes(conversation)) :]
        session.get_one(Message, message_id).confirmation_etat = "acceptee" if entree.accepte else "refusee"
        return enregistrer_reponse(session, conversation, reponse, outils, None)


@routes.get("/assistant/activite")
def lire_activite(identite: Connecte, base: BaseRH, apres: Annotated[int, Query(ge=0)] = 0) -> schemas.Activite:
    """Derniers appels reçus par le serveur MCP pour la personne connectée : c'est le suivi en direct."""
    with base.lire() as session:
        requete = select(AppelMCP).where(AppelMCP.employe_id == identite.employe_id, AppelMCP.id > apres)
        appels = session.scalars(requete.order_by(AppelMCP.id.desc()).limit(ACTIVITE_MAX)).all()
        champs = schemas.AppelVue.model_fields
        return schemas.Activite(appels=[{champ: getattr(a, champ) for champ in champs} for a in reversed(appels)])

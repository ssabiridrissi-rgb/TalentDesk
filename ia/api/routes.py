"""Routes du service IA, appelées par le backend."""

from datetime import date
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Form, Header, Request, UploadFile
from pydantic import BaseModel, Field

from agent import service
from agent.client_mcp import decouvrir_outils
from agent.schemas import ReponseIA
from agent.service import ErreurAgent, Identite
from configuration import LLM_FOURNISSEUR, LLM_MODELE, OLLAMA_URL
from rag.catalogue import choisir_en_vigueur, importer_document, lister_documents
from rag.indexation import indexer_corpus, ouvrir_index

routes = APIRouter(prefix="/ia")

TAILLE_FICHIER_MAX = 10 * 1024 * 1024
CHAMPS_DOCUMENT = ("code", "titre", "type_document", "categorie_personnel", "version", "date_effet")


class Message(BaseModel):
    """Phrase écrite par l'employé."""

    conversation_id: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=2000)


class ReponseConfirmation(BaseModel):
    """Clic sur « Confirmer » ou « Annuler »."""

    conversation_id: str = Field(min_length=1, max_length=100)
    confirmation_id: str
    accepte: bool


def lire_employe(authorization: Annotated[str, Header()] = "") -> Identite:
    """Vérifie le jeton de chaque appel."""
    return service.lire_identite(authorization.removeprefix("Bearer "))


def verifier_rh(identite: Annotated[Identite, Depends(lire_employe)]) -> Identite:
    """Réserve les documents au service RH."""
    if identite.role != "rh":
        raise ErreurAgent("NON_AUTORISE", "Cette action est réservée au service RH.")
    return identite


Employe = Annotated[Identite, Depends(lire_employe)]


@routes.post("/messages")
async def envoyer_message(entree: Message, requete: Request, identite: Employe) -> ReponseIA:
    """Envoie une phrase à l'assistant."""
    return await service.envoyer_message(requete.app.state.graphe, identite, entree.conversation_id, entree.message)


@routes.post("/confirmations")
async def confirmer(entree: ReponseConfirmation, requete: Request, identite: Employe) -> ReponseIA:
    """Confirme ou annule la demande en attente."""
    return await service.confirmer(
        requete.app.state.graphe, identite, entree.conversation_id, entree.confirmation_id, entree.accepte
    )


def decrire_document(fiche: dict, en_vigueur: bool) -> dict:
    """Garde les informations utiles à l'interface, sans le chemin du fichier."""
    return {**{champ: fiche[champ] for champ in CHAMPS_DOCUMENT}, "en_vigueur": en_vigueur}


@routes.get("/documents", dependencies=[Depends(verifier_rh)])
def voir_documents() -> dict:
    """Liste les documents et indique la version en vigueur."""
    fiches = lister_documents()
    actifs = choisir_en_vigueur(fiches, date.today())
    return {"documents": [decrire_document(fiche, fiche in actifs) for fiche in fiches]}


@routes.post("/documents", dependencies=[Depends(verifier_rh)])
def ajouter_document(
    fichier: UploadFile,
    titre: Annotated[str, Form()],
    type_document: Annotated[str, Form()],
    categorie_personnel: Annotated[str, Form()],
    version: Annotated[int, Form()],
    date_effet: Annotated[str, Form()],
    code: Annotated[str | None, Form()] = None,
    remplacer: Annotated[bool, Form()] = False,
) -> dict:
    """Importe un document, puis met l'index à jour."""
    contenu = fichier.file.read(TAILLE_FICHIER_MAX + 1)
    if len(contenu) > TAILLE_FICHIER_MAX:
        raise ErreurAgent("DOCUMENT_INVALIDE", "Le fichier dépasse 10 Mo.")
    metadonnees = {
        "titre": titre,
        "type_document": type_document,
        "categorie_personnel": categorie_personnel,
        "version": version,
        "date_effet": date_effet,
        "code": code,
    }
    fiche = importer_document(fichier.filename or "", contenu, metadonnees, remplacer)
    index = indexer_corpus()
    return {"document": decrire_document(fiche, date_effet <= date.today().isoformat()), **index}


@routes.post("/documents/reindexer", dependencies=[Depends(verifier_rh)])
def reindexer() -> dict:
    """Recrée l'index complet."""
    return indexer_corpus()


async def tester_modele() -> bool:
    """Vérifie que le modèle est installé dans Ollama. Groq est seulement un secours : il n'est pas appelé."""
    if LLM_FOURNISSEUR != "ollama":
        return True
    try:
        async with httpx.AsyncClient(timeout=3) as client:
            modeles = (await client.get(f"{OLLAMA_URL}/api/tags")).json()["models"]
    except httpx.HTTPError:
        return False
    return LLM_MODELE in [modele["name"] for modele in modeles]


@routes.get("/sante")
async def voir_sante() -> dict:
    """Donne l'état du modèle, de l'index et du serveur MCP."""
    fragments = len(ouvrir_index().get(include=[])["ids"])
    outils = await decouvrir_outils(service.creer_jeton_service())
    return {
        "modele": {"nom": LLM_MODELE, "disponible": await tester_modele()},
        "index": {"disponible": fragments > 0, "fragments": fragments},
        "mcp": {"disponible": bool(outils), "outils": sorted(outils)},
    }

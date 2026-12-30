"""Client MCP : connexion au serveur, découverte des outils, en-têtes et erreurs."""

import json
import logging

from langchain_core.tools import BaseTool
from langchain_mcp_adapters.client import MultiServerMCPClient

from configuration import MCP_URL

JOURNAL = logging.getLogger(__name__)

MESSAGE_INDISPONIBLE = "Le serveur des dossiers RH est indisponible pour le moment. Réessayez dans quelques minutes."
INDISPONIBLE = {"ok": False, "erreur": {"code": "MCP_INDISPONIBLE", "message": MESSAGE_INDISPONIBLE}}


async def decouvrir_outils(jeton: str, confirmation_id: str | None = None) -> dict[str, BaseTool]:
    """Demande au serveur la liste de ses outils. Le dictionnaire est vide si le serveur est arrêté.

    Le jeton et la confirmation passent dans les en-têtes : le modèle ne les voit jamais.
    """
    entetes = {"Authorization": f"Bearer {jeton}"}
    if confirmation_id:
        entetes["X-Confirmation-Id"] = confirmation_id
    client = MultiServerMCPClient({"rh": {"transport": "streamable_http", "url": MCP_URL, "headers": entetes}})
    try:
        outils = await client.get_tools()
    except Exception as erreur:
        # Selon le moment de la coupure, la bibliothèque renvoie des erreurs très différentes.
        JOURNAL.warning("Serveur MCP inaccessible : %r", erreur)
        return {}
    return {outil.name: outil for outil in outils}


async def appeler_outil(outils: dict[str, BaseTool], nom: str, parametres: dict) -> dict:
    """Appelle un outil et renvoie sa réponse au format du contrat."""
    if not outils:
        return INDISPONIBLE
    if nom not in outils:
        return {"ok": False, "erreur": {"code": "INTROUVABLE", "message": f"L'outil {nom} n'existe pas."}}
    try:
        message = await outils[nom].ainvoke({"type": "tool_call", "id": nom, "name": nom, "args": parametres})
    except Exception as erreur:
        JOURNAL.warning("Appel de %s impossible : %r", nom, erreur)
        return INDISPONIBLE

    if message.status == "error":
        texte = f"Paramètres refusés par l'outil : {message.text[:300]}"
        return {"ok": False, "erreur": {"code": "PARAMETRES_INVALIDES", "message": texte}}
    if message.artifact:
        return message.artifact["structured_content"]
    return json.loads(message.text)

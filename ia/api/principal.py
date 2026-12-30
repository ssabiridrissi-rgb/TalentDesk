"""Service IA, sur le port 8001.

Commande, depuis la racine du projet : uv run --directory ia python -m api.principal
"""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from agent.graphe import construire_graphe
from agent.service import ErreurAgent, prechauffer
from api.routes import routes
from configuration import AGENT_ETAT_CHEMIN, SECRET_JWT
from rag.embeddings import charger_embeddings
from rag.erreurs import ErreurDocument

STATUTS = {
    "NON_AUTORISE": 403,
    "INTROUVABLE": 404,
    "DOCUMENT_EXISTANT": 409,
    "DOCUMENT_INVALIDE": 422,
    "MODELE_INDISPONIBLE": 503,
}


@asynccontextmanager
async def demarrer(application: FastAPI) -> AsyncIterator[None]:
    """Ouvre la mémoire de l'agent, puis prépare les modèles sans retarder le démarrage."""
    if len(SECRET_JWT) < 32:
        raise RuntimeError("SECRET_JWT doit avoir au moins 32 caractères dans le fichier .env.")
    AGENT_ETAT_CHEMIN.parent.mkdir(parents=True, exist_ok=True)
    async with AsyncSqliteSaver.from_conn_string(str(AGENT_ETAT_CHEMIN)) as memoire:
        application.state.graphe = construire_graphe(memoire)
        await asyncio.to_thread(charger_embeddings)
        prechauffage = asyncio.create_task(prechauffer())
        yield
        prechauffage.cancel()


app = FastAPI(title="TalentDesk, service IA", lifespan=demarrer)
app.include_router(routes)


def repondre_erreur(code: str, message: str, statut: int) -> JSONResponse:
    """Écrit une erreur au format du contrat."""
    return JSONResponse({"erreur": {"code": code, "message": message}}, statut)


@app.exception_handler(ErreurAgent)
@app.exception_handler(ErreurDocument)
async def traiter_erreur(_requete: Request, erreur: ErreurAgent | ErreurDocument) -> JSONResponse:
    """Erreur prévue par le code."""
    return repondre_erreur(erreur.code, erreur.message, STATUTS.get(erreur.code, 400))


@app.exception_handler(RequestValidationError)
async def traiter_validation(_requete: Request, erreur: RequestValidationError) -> JSONResponse:
    """Champ absent ou incorrect dans l'appel."""
    champs = ", ".join(str(detail["loc"][-1]) for detail in erreur.errors())
    return repondre_erreur("REQUETE_INVALIDE", f"Champs absents ou incorrects : {champs}.", 422)


@app.exception_handler(Exception)
async def traiter_imprevu(_requete: Request, _erreur: Exception) -> JSONResponse:
    """Erreur non prévue : le détail reste dans le journal du serveur."""
    return repondre_erreur("ERREUR_INTERNE", "Une erreur est survenue. Réessayez.", 500)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s : %(message)s")
    uvicorn.run(app, host="127.0.0.1", port=8001)

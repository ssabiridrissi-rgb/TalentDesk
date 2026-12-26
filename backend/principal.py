"""Backend de TalentDesk, sur le port 8000.

Commande, depuis la racine du projet : uv run python -m backend.principal
Documentation Swagger : http://localhost:8000/docs
"""

import logging
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect

from backend import erreurs
from backend.configuration import ADRESSE, PORT, lire_secret, lire_url_interface
from backend.dependances import lire_base
from backend.routes import assistant, connexion, controle, employe, equipe, gestion
from backend.schemas import Erreur


@asynccontextmanager
async def demarrer(_application: FastAPI) -> AsyncIterator[None]:
    """Refuse de démarrer avec une clé trop courte."""
    lire_secret()
    yield


app = FastAPI(
    title="TalentDesk, backend",
    description="API de l'application RH. Connectez-vous avec `/api/auth/connexion`, puis collez le jeton "
    "dans « Authorize ». Toutes les données sont fictives.",
    version="1.0.0",
    lifespan=demarrer,
    responses={statut: {"model": Erreur} for statut in (401, 403, 404, 422)},
)
for module in (connexion, employe, equipe, assistant, gestion, controle):
    app.include_router(module.routes, prefix="/api")

erreurs.installer(app)
# Ajouté en dernier, donc exécuté en premier : même une erreur 500 garde les en-têtes CORS.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[lire_url_interface()],
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s : %(message)s")
    try:
        lire_secret()
    except RuntimeError as erreur:
        sys.exit(str(erreur))
    if not inspect(lire_base().moteur).has_table("utilisateurs"):
        sys.exit("La base n'existe pas. Lancez d'abord : uv run python -m base.creer_base")
    uvicorn.run(app, host=ADRESSE, port=PORT)


if __name__ == "__main__":
    main()

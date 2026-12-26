"""Toutes les erreurs sortent d'ici, au même format : {"erreur": {"code", "message"}}."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from regles_rh.erreurs import ErreurRH

JOURNAL = logging.getLogger(__name__)

# Une règle RH non respectée, comme SOLDE_INSUFFISANT, donne 422.
STATUTS = {
    "NON_CONNECTE": 401,
    "NON_AUTORISE": 403,
    "INTROUVABLE": 404,
    "DEMANDE_DEJA_TRAITEE": 409,
    "DOCUMENT_EXISTANT": 409,
    "EMAIL_EXISTANT": 409,
    "ERREUR_INTERNE": 500,
    "IA_INDISPONIBLE": 503,
    "MODELE_INDISPONIBLE": 503,
}


def repondre(code: str, message: str, statut: int | None = None) -> JSONResponse:
    return JSONResponse({"erreur": {"code": code, "message": message}}, statut or STATUTS.get(code, 422))


async def traiter_erreur_rh(_requete: Request, erreur: ErreurRH) -> JSONResponse:
    """Erreur prévue : règle non respectée, droit manquant, élément introuvable."""
    return repondre(erreur.code, erreur.message)


async def traiter_validation(_requete: Request, erreur: RequestValidationError) -> JSONResponse:
    """Champ absent ou incorrect. La valeur reçue n'est pas répétée : ce peut être un mot de passe."""
    champs = {[partie for partie in detail["loc"] if isinstance(partie, str)][-1] for detail in erreur.errors()}
    return repondre("REQUETE_INVALIDE", f"Champs absents ou incorrects : {', '.join(sorted(champs))}.")


async def traiter_http(_requete: Request, erreur: HTTPException) -> JSONResponse:
    """Adresse inconnue ou mauvaise méthode."""
    code = "INTROUVABLE" if erreur.status_code == 404 else "REQUETE_INVALIDE"
    return repondre(code, "Cette adresse n'existe pas dans l'API.", erreur.status_code)


async def proteger(requete: Request, suite):
    """Attrape les erreurs imprévues : le détail reste dans le journal du serveur."""
    try:
        reponse = await suite(requete)
    except Exception:
        JOURNAL.exception("Erreur imprévue : %s %s", requete.method, requete.url.path)
        reponse = repondre("ERREUR_INTERNE", "Une erreur est survenue. Réessayez dans un instant.")
    # Un salaire ne doit pas rester dans le cache d'un navigateur partagé.
    reponse.headers["Cache-Control"] = "no-store"
    return reponse


def installer(application: FastAPI) -> None:
    application.add_exception_handler(ErreurRH, traiter_erreur_rh)
    application.add_exception_handler(RequestValidationError, traiter_validation)
    application.add_exception_handler(HTTPException, traiter_http)
    application.middleware("http")(proteger)

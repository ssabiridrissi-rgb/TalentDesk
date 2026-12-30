"""Identité de l'employé, lue dans le jeton signé par le backend."""

import os

import jwt
from fastmcp.server.dependencies import get_http_headers
from sqlalchemy.orm import Session

from base.modeles import Employe
from regles_rh.erreurs import ErreurRH

MESSAGE = "Session absente ou expirée. Reconnectez-vous."


def lire_secret() -> str:
    """Lit la clé commune aux services. Une clé courte se devine : le serveur refuse de démarrer."""
    secret = os.getenv("SECRET_JWT", "")
    if len(secret) < 32:
        raise SystemExit("SECRET_JWT doit contenir au moins 32 caractères. Voir le fichier .env.")
    return secret


def lire_employe_id() -> int:
    """Vérifie le jeton de l'en-tête. Le modèle ne le voit pas et ne peut donc pas choisir l'employé."""
    jeton = get_http_headers(include={"authorization"}).get("authorization", "").removeprefix("Bearer ")
    try:
        contenu = jwt.decode(jeton, lire_secret(), algorithms=["HS256"], options={"require": ["exp"]})
        return int(contenu["employe_id"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError) as erreur:
        raise ErreurRH("NON_AUTORISE", MESSAGE) from erreur


def lire_confirmation() -> str | None:
    """Lit l'identifiant ajouté par le code de l'agent après le « oui » de l'employé."""
    return get_http_headers().get("x-confirmation-id") or None


def ouvrir_dossier(session: Session, employe_id: int) -> Employe:
    """Charge l'employé connecté. Un compte désactivé perd l'accès, même avec un jeton encore valable."""
    employe = session.get(Employe, employe_id)
    if employe is None or not employe.utilisateur.actif:
        raise ErreurRH("NON_AUTORISE", MESSAGE)
    return employe

"""Réglages du backend, lus dans le fichier .env à la racine du projet."""

import os
from datetime import timedelta

ADRESSE, PORT = "127.0.0.1", 8000
DUREE_JETON = timedelta(hours=8)


def lire_secret() -> str:
    """Clé commune aux services, qui signe les jetons. Une clé courte se devine : le backend refuse de démarrer."""
    secret = os.getenv("SECRET_JWT", "")
    if len(secret) < 32:
        raise RuntimeError("SECRET_JWT doit contenir au moins 32 caractères. Voir le fichier .env.")
    return secret


def lire_url_ia() -> str:
    # Windows essaie d'abord IPv6 pour « localhost » et perd du temps à chaque appel.
    return os.getenv("IA_URL", "http://localhost:8001").replace("//localhost", "//127.0.0.1").rstrip("/")


def lire_url_interface() -> str:
    return os.getenv("INTERFACE_URL", "http://localhost:5173").rstrip("/")

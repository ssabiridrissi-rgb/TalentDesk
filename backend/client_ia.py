"""Appels vers le service IA, sur le port 8001. Le jeton de l'employé est transmis tel quel."""

import logging

import httpx

from backend.configuration import lire_url_ia
from regles_rh.erreurs import ErreurRH

JOURNAL = logging.getLogger(__name__)
# Le modèle local peut mettre 100 secondes à répondre.
DELAI_REPONSE = 300
PANNE = "L'assistant est indisponible pour le moment. Vos formulaires fonctionnent toujours."


def appeler(methode: str, chemin: str, jeton: str = "", delai: float = DELAI_REPONSE, **contenu) -> dict:
    """Appelle le service IA. Une panne ou une erreur devient une ErreurRH, avec son message d'origine."""
    entetes = {"Authorization": f"Bearer {jeton}"} if jeton else {}
    try:
        # trust_env=False : un proxy réglé sur le PC ne doit pas recevoir ces appels locaux.
        with httpx.Client(timeout=httpx.Timeout(delai, connect=5), trust_env=False) as client:
            reponse = client.request(methode, lire_url_ia() + chemin, headers=entetes, **contenu)
        donnees = reponse.json()
        if reponse.is_success:
            return donnees
        erreur = ErreurRH(donnees["erreur"]["code"], donnees["erreur"]["message"])
    except (httpx.HTTPError, ValueError, KeyError, TypeError) as cause:
        JOURNAL.warning("Service IA inaccessible : %r", cause)
        raise ErreurRH("IA_INDISPONIBLE", PANNE) from cause
    raise erreur

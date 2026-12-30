"""Ce que les routes reçoivent automatiquement : la base, la date du jour et la personne connectée."""

import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from backend.configuration import DUREE_JETON, lire_secret
from base.connexion import Base, lire_chemin
from base.modeles import Utilisateur
from regles_rh.erreurs import ErreurRH


@lru_cache
def lire_base() -> Base:
    """Ouvre la base une seule fois."""
    return Base(lire_chemin())


def lire_jour() -> date:
    """Date du jour. Les tests la remplacent par une date fixe."""
    return date.today()


BaseRH = Annotated[Base, Depends(lire_base)]
Jour = Annotated[date, Depends(lire_jour)]


@dataclass(frozen=True)
class Identite:
    """Personne connectée. Elle vient du jeton signé, jamais d'un champ envoyé par l'interface."""

    employe_id: int
    role: str
    jeton: str


def creer_jeton(utilisateur: Utilisateur) -> str:
    """Signe un jeton au format du contrat. Le service IA et le serveur MCP vérifient le même."""
    contenu = {
        "sub": str(utilisateur.id),
        "employe_id": utilisateur.employe_id,
        "role": utilisateur.role,
        "service_id": utilisateur.employe.service_id,
        "exp": int(time.time() + DUREE_JETON.total_seconds()),
    }
    return jwt.encode(contenu, lire_secret(), "HS256")


Entete = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]


def lire_identite(entete: Entete, base: BaseRH) -> Identite:
    """Vérifie le jeton, puis le compte : une désactivation ou un nouveau rôle agit tout de suite."""
    refus = ErreurRH("NON_CONNECTE", "Session absente ou expirée. Reconnectez-vous.")
    if entete is None:
        raise refus
    try:
        contenu = jwt.decode(entete.credentials, lire_secret(), algorithms=["HS256"], options={"require": ["exp"]})
        employe_id = int(contenu["employe_id"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError) as erreur:
        raise refus from erreur
    with base.lire() as session:
        compte = session.scalar(select(Utilisateur).where(Utilisateur.employe_id == employe_id))
        # Les autres services lisent le rôle dans le jeton : après un changement, il faut un nouveau jeton.
        if compte is None or not compte.actif or compte.role != contenu.get("role"):
            raise refus
        return Identite(employe_id, compte.role, entete.credentials)


Connecte = Annotated[Identite, Depends(lire_identite)]


def exiger(*roles: str) -> Callable[[Identite], Identite]:
    """Réserve une route à certains rôles."""

    def verifier(identite: Connecte) -> Identite:
        if identite.role not in roles:
            raise ErreurRH("NON_AUTORISE", "Votre rôle ne permet pas cette action.")
        return identite

    return verifier


Validateur = Annotated[Identite, Depends(exiger("manager", "rh"))]
GestionnaireRH = Annotated[Identite, Depends(exiger("rh"))]

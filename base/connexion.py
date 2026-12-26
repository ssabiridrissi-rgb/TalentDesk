"""Connexion à la base SQLite. Le chemin vient de BASE_CHEMIN, dans le fichier .env."""

import os
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session

RACINE = Path(__file__).parents[1]
load_dotenv(RACINE / ".env")


def lire_chemin() -> Path:
    """Renvoie le fichier de la base."""
    return RACINE / os.getenv("BASE_CHEMIN", "donnees/talentdesk.db")


class Base:
    """Une base ouverte. `lire` sert à consulter, `ecrire` enregistre tout ou rien."""

    def __init__(self, chemin: Path) -> None:
        self.chemin = chemin
        chemin.parent.mkdir(parents=True, exist_ok=True)
        self.moteur: Engine = create_engine(f"sqlite:///{chemin}")
        event.listen(self.moteur, "connect", _regler_connexion)
        event.listen(self.moteur, "begin", _commencer)

    @contextmanager
    def lire(self) -> Iterator[Session]:
        """Ouvre une session de lecture. Rien n'est enregistré."""
        with Session(self.moteur) as session:
            yield session

    @contextmanager
    def ecrire(self) -> Iterator[Session]:
        """Ouvre une session d'écriture : enregistrée à la fin, annulée en cas d'erreur.

        Une seule écriture se fait à la fois. Deux personnes ne peuvent donc pas prendre la même dernière place.
        """
        with Session(self.moteur.execution_options(ecriture=True)) as session, session.begin():
            yield session


def _regler_connexion(connexion, _infos) -> None:
    """Active les clés étrangères et laisse le backend et le serveur MCP utiliser la base en même temps."""
    # Sans cette ligne, Python choisit lui-même le début des transactions et `_commencer` ne sert à rien.
    connexion.isolation_level = None
    connexion.execute("PRAGMA foreign_keys = ON")
    connexion.execute("PRAGMA busy_timeout = 5000")
    connexion.execute("PRAGMA journal_mode = WAL")


def _commencer(connexion) -> None:
    """Réserve la base dès le début d'une écriture, avant de lire les soldes et les places."""
    ecriture = connexion.get_execution_options().get("ecriture")
    connexion.exec_driver_sql("BEGIN IMMEDIATE" if ecriture else "BEGIN")

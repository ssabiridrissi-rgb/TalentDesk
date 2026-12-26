"""Base de test, créée à une date fixe : les résultats ne changent pas selon le jour."""

import shutil
from datetime import date

import pytest

from base.connexion import Base
from base.creer_base import creer_base

INSTALLATION = date(2026, 12, 26)
KARIM, NADIA, MEHDI, SALMA, HIND, OMAR, RACHID, IMANE = range(1, 9)


@pytest.fixture(scope="session")
def modele_de_base(tmp_path_factory):
    """Crée une seule fois la base remplie."""
    chemin = tmp_path_factory.mktemp("base") / "modele.db"
    base = Base(chemin)
    creer_base(base, INSTALLATION)
    base.moteur.dispose()
    return chemin


@pytest.fixture
def base(modele_de_base, tmp_path) -> Base:
    """Donne à chaque test sa propre copie."""
    chemin = tmp_path / "test.db"
    shutil.copy(modele_de_base, chemin)
    return Base(chemin)

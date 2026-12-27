"""Préparations partagées par plusieurs fichiers de tests."""

from datetime import date

import pytest

from rag import catalogue, indexation
from rag.indexation import indexer_corpus, ouvrir_client, ouvrir_index

JOUR = date(2026, 12, 26)


@pytest.fixture(scope="module")
def index(tmp_path_factory):
    """Crée un vrai index ChromaDB dans un dossier temporaire."""
    ancien, imports = indexation.CHROMA_DOSSIER, catalogue.DOSSIER_IMPORTS
    indexation.CHROMA_DOSSIER = tmp_path_factory.mktemp("chroma")
    # Un document importé dans l'application ne doit pas changer le résultat des tests.
    catalogue.DOSSIER_IMPORTS = tmp_path_factory.mktemp("imports")
    ouvrir_client.cache_clear()
    ouvrir_index.cache_clear()
    indexer_corpus(JOUR)
    yield ouvrir_index()
    indexation.CHROMA_DOSSIER, catalogue.DOSSIER_IMPORTS = ancien, imports
    ouvrir_client.cache_clear()
    ouvrir_index.cache_clear()

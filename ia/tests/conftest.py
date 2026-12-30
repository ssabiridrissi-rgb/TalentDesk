"""Préparations partagées par plusieurs fichiers de tests."""

from datetime import date

import pytest

from rag import indexation
from rag.indexation import indexer_corpus, ouvrir_client, ouvrir_index

JOUR = date(2026, 12, 26)


@pytest.fixture(scope="module")
def index(tmp_path_factory):
    """Crée un vrai index ChromaDB dans un dossier temporaire."""
    ancien = indexation.CHROMA_DOSSIER
    indexation.CHROMA_DOSSIER = tmp_path_factory.mktemp("chroma")
    ouvrir_client.cache_clear()
    ouvrir_index.cache_clear()
    indexer_corpus(JOUR)
    yield ouvrir_index()
    indexation.CHROMA_DOSSIER = ancien
    ouvrir_client.cache_clear()
    ouvrir_index.cache_clear()

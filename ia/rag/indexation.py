"""Étape 5 : ranger les fragments et leurs vecteurs dans ChromaDB."""

from datetime import date
from functools import lru_cache
from threading import Lock

from langchain_chroma import Chroma
from langchain_core.documents import Document

from configuration import CHROMA_DOSSIER
from rag.catalogue import choisir_en_vigueur, lister_documents, preparer_fragments
from rag.embeddings import charger_embeddings

# Une recherche attend la fin d'une mise à jour, pour ne jamais lire un index vide.
VERROU = Lock()


@lru_cache(maxsize=1)
def ouvrir_index() -> Chroma:
    """Ouvre la base vectorielle gardée sur le disque."""
    return Chroma(
        collection_name="talentdesk",
        embedding_function=charger_embeddings(),
        persist_directory=str(CHROMA_DOSSIER),
        collection_configuration={"hnsw": {"space": "cosine"}},
    )


def ajouter_contexte(fragment: Document) -> Document:
    """Ajoute le titre du document et de la section au texte, pour que la recherche les utilise."""
    infos = fragment.metadata
    texte = f"{infos['document']}. {infos['section']}\n{fragment.page_content}"
    return Document(page_content=texte, metadata=infos)


def indexer_corpus(jour: date | None = None) -> dict:
    """Recrée l'index avec la version en vigueur de chaque document."""
    fiches = choisir_en_vigueur(lister_documents(), jour or date.today())

    # Tous les fichiers sont lus avant de vider l'index : une erreur de lecture laisse l'ancien index intact.
    fragments = []
    for fiche in fiches:
        for fragment in preparer_fragments(fiche):
            fragments.append(ajouter_contexte(fragment))

    # L'index est recréé à neuf : réécrire des fragments déjà présents rend parfois un passage introuvable.
    with VERROU:
        index = ouvrir_index()
        index.reset_collection()
        index.add_documents(fragments)
    return {"documents": len(fiches), "fragments": len(fragments)}

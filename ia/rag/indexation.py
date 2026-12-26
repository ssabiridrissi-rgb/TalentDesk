"""Étape 5 : ranger les fragments et leurs vecteurs dans ChromaDB."""

from datetime import date
from functools import lru_cache
from threading import Lock

import chromadb
from chromadb.api import ClientAPI
from chromadb.config import Settings
from langchain_chroma import Chroma
from langchain_core.documents import Document

from configuration import CHROMA_DOSSIER
from rag.catalogue import choisir_en_vigueur, lister_documents, preparer_fragments
from rag.embeddings import charger_embeddings

# Une recherche attend la fin d'une mise à jour, pour ne jamais lire un index vide.
VERROU = Lock()


NOM_COLLECTION = "talentdesk"


@lru_cache(maxsize=1)
def ouvrir_client() -> ClientAPI:
    """Ouvre ChromaDB, gardé sur le disque."""
    return chromadb.PersistentClient(path=str(CHROMA_DOSSIER), settings=Settings(anonymized_telemetry=False))


@lru_cache(maxsize=1)
def ouvrir_index() -> Chroma:
    """Donne à LangChain la base vectorielle et le modèle d'embeddings."""
    return Chroma(
        client=ouvrir_client(),
        collection_name=NOM_COLLECTION,
        embedding_function=charger_embeddings(),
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

    # Tout est préparé avant de vider l'index : une erreur laisse l'ancien index intact.
    fragments = []
    for fiche in fiches:
        for fragment in preparer_fragments(fiche):
            fragments.append(ajouter_contexte(fragment))
    textes = [fragment.page_content for fragment in fragments]
    vecteurs = charger_embeddings().embed_documents(textes)

    # L'index est recréé à neuf : réécrire des fragments déjà présents rend parfois un passage introuvable.
    with VERROU:
        ouvrir_index().reset_collection()
        ouvrir_client().get_collection(NOM_COLLECTION).add(
            ids=[str(numero) for numero in range(len(fragments))],
            documents=textes,
            embeddings=vecteurs,
            metadatas=[fragment.metadata for fragment in fragments],
        )
    return {"documents": len(fiches), "fragments": len(fragments)}

"""Réglages du service IA, lus dans le fichier .env à la racine du projet."""

import os
from pathlib import Path

from dotenv import load_dotenv

RACINE = Path(__file__).parents[1]
load_dotenv(RACINE / ".env")

DOSSIER_CORPUS = RACINE / "corpus"
# Documents ajoutés depuis l'interface. Ils ne sont pas envoyés sur GitHub.
DOSSIER_IMPORTS = RACINE / "donnees" / "documents_importes"

CHROMA_DOSSIER = RACINE / os.getenv("CHROMA_DOSSIER", "donnees/chroma")
EMBEDDINGS_MODELE = os.getenv("EMBEDDINGS_MODELE", "intfloat/multilingual-e5-small")

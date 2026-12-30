"""Réglages du service IA, lus dans le fichier .env à la racine du projet."""

import os
from pathlib import Path

from dotenv import load_dotenv

RACINE = Path(__file__).parents[1]
load_dotenv(RACINE / ".env")

DOSSIER_CORPUS = RACINE / "corpus"
# Documents ajoutés depuis l'interface. Ils ne sont pas envoyés sur GitHub.
DOSSIER_IMPORTS = RACINE / os.getenv("DOSSIER_IMPORTS", "donnees/documents_importes")

CHROMA_DOSSIER = RACINE / os.getenv("CHROMA_DOSSIER", "donnees/chroma")
EMBEDDINGS_MODELE = os.getenv("EMBEDDINGS_MODELE", "intfloat/multilingual-e5-small")

# Modèle de langage : « ollama » (principal, sur le PC) ou « groq » (secours)
LLM_FOURNISSEUR = os.getenv("LLM_FOURNISSEUR", "ollama")
LLM_MODELE = os.getenv("LLM_MODELE", "qwen3.5:9b")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").replace("//localhost", "//127.0.0.1")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")

# Serveur MCP et jeton de connexion
# Windows essaie d'abord IPv6 pour « localhost » et perd du temps à chaque appel.
MCP_URL = os.getenv("MCP_URL", "http://localhost:8002/mcp").replace("//localhost", "//127.0.0.1")
SECRET_JWT = os.getenv("SECRET_JWT", "")
AGENT_ETAT_CHEMIN = RACINE / os.getenv("AGENT_ETAT_CHEMIN", "donnees/agent.db")

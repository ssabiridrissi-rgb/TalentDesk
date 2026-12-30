"""Choix du modèle de langage, selon le fichier .env."""

from functools import lru_cache

from langchain_core.language_models import BaseChatModel
from langchain_core.runnables import Runnable
from langchain_core.tools import BaseTool
from langchain_groq import ChatGroq
from langchain_ollama import ChatOllama

from configuration import GROQ_API_KEY, LLM_FOURNISSEUR, LLM_MODELE, OLLAMA_URL

# Qwen3.5 a par défaut une pénalité de répétition, mauvaise pour recopier une date ou un numéro.
OPTIONS_OLLAMA = {"temperature": 0, "presence_penalty": 0, "num_ctx": 8192, "num_predict": 400}


@lru_cache(maxsize=1)
def charger_modele() -> BaseChatModel:
    """Prépare le modèle. Changer de fournisseur demande seulement de changer le .env."""
    if LLM_FOURNISSEUR == "groq":
        return ChatGroq(model=LLM_MODELE, api_key=GROQ_API_KEY, temperature=0)
    if LLM_FOURNISSEUR != "ollama":
        raise ValueError("LLM_FOURNISSEUR doit être « ollama » ou « groq ».")
    return ChatOllama(
        model=LLM_MODELE,
        base_url=OLLAMA_URL,
        reasoning=False,  # sans raisonnement caché : la réponse arrive plus vite
        keep_alive="1h",  # le modèle reste en mémoire entre deux questions
    )


def lier_outils(modele: BaseChatModel, outils: list[BaseTool]) -> Runnable:
    """Donne au modèle la liste des outils qu'il peut choisir."""
    if LLM_FOURNISSEUR == "ollama":
        return modele.bind_tools(outils, options=OPTIONS_OLLAMA)
    return modele.bind_tools(outils)

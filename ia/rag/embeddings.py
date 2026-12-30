"""Étape 4 : transformer un texte en vecteur avec le modèle E5.

Le modèle est utilisé au format ONNX : il n'a pas besoin de PyTorch et il est léger.
"""

from functools import lru_cache

import numpy as np
import onnxruntime
from huggingface_hub import hf_hub_download
from langchain_core.embeddings import Embeddings
from tokenizers import Tokenizer

from configuration import EMBEDDINGS_MODELE

LONGUEUR_MAX = 512  # limite du modèle E5, en morceaux de mots
TAILLE_LOT = 16


def trouver_fichier(nom: str) -> str:
    """Trouve un fichier du modèle sur le PC. Il est téléchargé seulement la première fois."""
    try:
        return hf_hub_download(EMBEDDINGS_MODELE, nom, local_files_only=True)
    except FileNotFoundError:
        return hf_hub_download(EMBEDDINGS_MODELE, nom)


class EmbeddingsE5(Embeddings):
    """Modèle d'embeddings, au format attendu par LangChain."""

    def __init__(self) -> None:
        self.decoupeur = Tokenizer.from_file(trouver_fichier("onnx/tokenizer.json"))
        self.decoupeur.enable_truncation(LONGUEUR_MAX)
        self.decoupeur.enable_padding(pad_id=1, pad_token="<pad>")
        self.modele = onnxruntime.InferenceSession(
            trouver_fichier("onnx/model.onnx"), providers=["CPUExecutionProvider"]
        )

    def calculer(self, textes: list[str]) -> list[list[float]]:
        """Calcule un vecteur de 384 nombres par texte."""
        encodages = self.decoupeur.encode_batch(textes)
        identifiants = np.array([e.ids for e in encodages], dtype=np.int64)
        masque = np.array([e.attention_mask for e in encodages], dtype=np.int64)
        entrees = {
            "input_ids": identifiants,
            "attention_mask": masque,
            "token_type_ids": np.zeros_like(identifiants),
        }
        mots = self.modele.run(None, entrees)[0]

        # Le vecteur du texte est la moyenne des vecteurs de ses mots, sans compter le remplissage.
        poids = masque[..., None]
        moyennes = (mots * poids).sum(axis=1) / poids.sum(axis=1)
        return (moyennes / np.linalg.norm(moyennes, axis=1, keepdims=True)).tolist()

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Vecteurs des fragments. E5 demande le préfixe « passage: »."""
        vecteurs = []
        for debut in range(0, len(texts), TAILLE_LOT):
            lot = texts[debut : debut + TAILLE_LOT]
            vecteurs += self.calculer([f"passage: {texte}" for texte in lot])
        return vecteurs

    def embed_query(self, text: str) -> list[float]:
        """Vecteur d'une question. E5 demande le préfixe « query: »."""
        return self.calculer([f"query: {text}"])[0]


@lru_cache(maxsize=1)
def charger_embeddings() -> EmbeddingsE5:
    """Charge le modèle une seule fois, car il est long à ouvrir."""
    return EmbeddingsE5()

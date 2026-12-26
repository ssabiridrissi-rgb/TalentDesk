"""Étape 6 : trouver les bons passages et préparer le contexte donné au modèle."""

from langchain_core.documents import Document

from rag.indexation import VERROU, ouvrir_index

# Comparer deux dispositifs demande plusieurs passages. Ce nombre a été choisi avec tests/evaluer_recherche.py.
NOMBRE_PASSAGES = 7
# Sous ce score, un passage n'a presque aucun rapport avec la question.
SCORE_MINIMUM = 0.80
# Écart accepté avec le meilleur passage. Avec 0,02, il reste environ 4 passages sur 7.
ECART_MAXIMUM = 0.02
ROLES_ENCADREMENT = ("manager", "rh")


def rechercher(question: str, role: str = "employe", nombre: int = NOMBRE_PASSAGES) -> list[tuple[Document, float]]:
    """Renvoie les passages les plus proches de la question, avec leur score de 0 à 1."""
    # Les documents destinés aux managers ne servent pas à répondre à un employé.
    filtre = None if role in ROLES_ENCADREMENT else {"categorie_personnel": {"$ne": "managers"}}
    with VERROU:
        resultats = ouvrir_index().similarity_search_with_score(question, k=nombre, filter=filtre)

    passages = []
    for fragment, distance in resultats:
        score = 1 - distance
        if score >= SCORE_MINIMUM:
            passages.append((fragment, score))
    return passages


def garder_les_plus_proches(passages: list[tuple[Document, float]]) -> list[tuple[Document, float]]:
    """Garde les passages presque aussi bons que le premier : le modèle lit moins et répond plus vite."""
    if not passages:
        return []
    meilleur = passages[0][1]
    return [passage for passage in passages if passage[1] >= meilleur - ECART_MAXIMUM]


def construire_contexte(passages: list[tuple[Document, float]], debut: int = 1) -> str:
    """Écrit les passages avec leur source, pour que le modèle puisse les citer."""
    blocs = []
    for numero, (fragment, _score) in enumerate(passages, start=debut):
        infos = fragment.metadata
        # Un document importé ne doit pas pouvoir imiter nos étiquettes de source.
        texte = fragment.page_content.replace("[Source", "(Source")
        source = f"{infos['document']}, section {infos['section']}, version {infos['version']}"
        blocs.append(f"[Source {numero} : {source}, date d'effet {infos['date_effet']}]\n{texte}")
    return "\n\n".join(blocs)


def lister_sources(passages: list[tuple[Document, float]]) -> list[dict]:
    """Prépare les sources au format du contrat, pour l'interface."""
    sources = []
    for fragment, _score in passages:
        infos = fragment.metadata
        source = {nom: infos[nom] for nom in ("document", "section", "version", "date_effet")}
        # La première ligne répète le titre : l'extrait commence juste après.
        source["extrait"] = fragment.page_content.split("\n", 1)[1]
        sources.append(source)
    return sources

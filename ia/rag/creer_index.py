"""Crée l'index complet et montre le résultat de chaque étape.

Commande, depuis la racine du projet : uv run --directory ia python -m rag.creer_index
Arrêter le service IA avant : il garde l'index ouvert.
"""

from datetime import date

from rag.catalogue import choisir_en_vigueur, lister_documents, preparer_fragments
from rag.extraction import extraire_texte
from rag.indexation import indexer_corpus
from rag.nettoyage import nettoyer_texte
from rag.recherche import rechercher

QUESTION_EXEMPLE = "Quel préavis faut-il respecter pour poser une semaine de congé ?"


def afficher_chaine() -> None:
    """Lance toute la chaîne sur le corpus."""
    fiches = lister_documents()
    en_vigueur = choisir_en_vigueur(fiches, date.today())

    print("1. Documents lus")
    for fiche in fiches:
        etat = "gardé" if fiche in en_vigueur else "écarté (version non en vigueur)"
        print(f"   {fiche['titre']}, version {fiche['version']} : {etat}")

    exemple = en_vigueur[0]
    brut = extraire_texte(exemple["chemin"])
    propre = nettoyer_texte(brut, est_pdf=exemple["chemin"].suffix == ".pdf")
    print(f"\n2. Extraction et nettoyage de « {exemple['titre']} »")
    print(f"   {len(brut.splitlines())} lignes lues, {len(propre.splitlines())} lignes après nettoyage")

    print("\n3. Découpage : fragments par document")
    for fiche in en_vigueur:
        print(f"   {fiche['titre']} : {len(preparer_fragments(fiche))}")

    fragment = next(f for f in preparer_fragments(exemple) if "Préavis" in f.metadata["section"])
    print("\n4. Exemple de fragment")
    print(f"   {fragment.page_content}")
    print(f"   Métadonnées : {fragment.metadata}")

    print("\n5. Embeddings et indexation dans ChromaDB")
    resultat = indexer_corpus()
    print(f"   {resultat['documents']} documents et {resultat['fragments']} fragments indexés")

    print(f"\n6. Recherche : {QUESTION_EXEMPLE}")
    for passage, score in rechercher(QUESTION_EXEMPLE):
        infos = passage.metadata
        print(f"   {score:.3f}  {infos['document']}, {infos['section']} (version {infos['version']})")


if __name__ == "__main__":
    afficher_chaine()

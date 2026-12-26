"""Étape 3 : découper un document par disposition et ajouter les métadonnées."""

import re
from textwrap import wrap

from langchain_core.documents import Document

from rag.nettoyage import TITRE_SECTION

# Le modèle E5 lit 512 morceaux de mots, soit environ 1500 caractères en gardant une marge.
TAILLE_MAX = 1200
INFOS_DOCUMENT = re.compile(r"^(Version|Date d'effet|Public visé) : ")


def retirer_entete(texte: str, fiche: dict) -> str:
    """Retire le titre et les informations du début, déjà gardés dans les métadonnées."""
    lignes = texte.splitlines()
    # Un PDF d'une seule page garde son en-tête, par exemple « Politique de congés, version 1 ».
    entete = f"{fiche['titre']}, version {fiche['version']}"
    while lignes and (lignes[0] == fiche["titre"] or lignes[0].startswith(entete) or INFOS_DOCUMENT.match(lignes[0])):
        lignes.pop(0)
    return "\n".join(lignes)


def decouper_par_titres(texte: str) -> list[tuple[str, str]]:
    """Renvoie une liste (titre de section, contenu), ou une liste vide s'il n'y a aucun titre."""
    if not re.search(TITRE_SECTION.pattern, texte, flags=re.MULTILINE):
        return []

    sections = [("Introduction", "")]
    for ligne in texte.splitlines():
        if TITRE_SECTION.match(ligne):
            sections.append((ligne, ""))
        else:
            titre, contenu = sections[-1]
            sections[-1] = (titre, f"{contenu}\n{ligne}".strip())

    if not sections[0][1]:
        sections.pop(0)
    # Un titre sans contenu est peut-être un élément de liste : son texte est gardé.
    return [(titre, contenu or titre) for titre, contenu in sections]


def couper_texte_long(texte: str) -> list[str]:
    """Coupe un texte trop long pour le modèle, entre deux lignes ou entre deux mots."""
    parties = [""]
    for ligne in texte.splitlines():
        for morceau in wrap(ligne, TAILLE_MAX):
            if parties[-1] and len(parties[-1]) + len(morceau) > TAILLE_MAX:
                parties.append("")
            parties[-1] = f"{parties[-1]}\n{morceau}".strip()
    return parties


def decouper_en_sections(texte: str) -> list[tuple[str, str]]:
    """Garde chaque section entière si possible. Une section trop longue donne plusieurs parties."""
    sections = []
    for titre, contenu in decouper_par_titres(texte) or [("Document", texte)]:
        parties = couper_texte_long(contenu)
        if len(parties) == 1:
            sections.append((titre, contenu))
        else:
            for numero, partie in enumerate(parties, start=1):
                sections.append((f"{titre} (partie {numero})", partie))
    return sections


def trouver_public(contenu: str, categorie: str) -> str:
    """Lit le public visé dans la section, ou reprend celui du document."""
    trouve = re.search(r"^Public visé : (.+)$", contenu, flags=re.MULTILINE)
    return trouve.group(1) if trouve else categorie


def decouper_document(texte: str, fiche: dict) -> list[Document]:
    """Crée un fragment par section : la règle, le public visé et les exceptions restent ensemble."""
    texte = retirer_entete(texte, fiche)
    fragments = []
    for titre, contenu in decouper_en_sections(texte):
        metadonnees = {
            "code": fiche["code"],
            "document": fiche["titre"],
            "type_document": fiche["type_document"],
            "categorie_personnel": fiche["categorie_personnel"],
            "public_vise": trouver_public(contenu, fiche["categorie_personnel"]),
            "version": fiche["version"],
            "date_effet": fiche["date_effet"],
            "section": titre,
        }
        fragments.append(Document(page_content=contenu, metadata=metadonnees))
    return fragments

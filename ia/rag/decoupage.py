"""Étape 3 : découper un document par disposition et ajouter les métadonnées."""

import re
from textwrap import wrap

from langchain_core.documents import Document

from rag.nettoyage import TITRE_SECTION

# Le modèle E5 lit 512 morceaux de mots. Un tableau de chiffres en demande environ un tous les 2 caractères.
TAILLE_MAX = 800
# Un titre est court. Une ligne numérotée plus longue est une phrase.
TITRE_MAX = 80
INFOS_DOCUMENT = re.compile(r"^(Version|Date d'effet|Public visé) : ")


def retirer_entete(texte: str, fiche: dict) -> str:
    """Retire le titre et les informations du début, déjà gardés dans les métadonnées."""
    lignes = texte.splitlines()
    # Un PDF d'une seule page garde son en-tête, par exemple « Politique de congés, version 1 ».
    entete = f"{fiche['titre']}, version {fiche['version']}"
    while lignes and (lignes[0] == fiche["titre"] or lignes[0].startswith(entete) or INFOS_DOCUMENT.match(lignes[0])):
        lignes.pop(0)
    return "\n".join(lignes)


def lire_numero(ligne: str) -> tuple[int, int] | None:
    """Lit le numéro d'un titre : « 2. Préavis » donne (2, 0) et « 2.1 Exemple » donne (2, 1)."""
    if not TITRE_SECTION.match(ligne):
        return None
    morceaux = ligne.split(" ")[0].strip(".").split(".")
    return int(morceaux[0]), int(morceaux[1]) if len(morceaux) == 2 else 0


def est_nouvelle_section(ligne: str, dernier: tuple[int, int], contenu: str) -> bool:
    """Distingue un titre de section d'une liste numérotée placée dans une section."""
    partie, sous_partie = dernier
    # On accepte un numéro d'écart : un titre mal lu ne doit pas faire perdre tous les suivants.
    suivants = ((partie + 1, 0), (partie + 2, 0), (partie, sous_partie + 1), (partie, sous_partie + 2))
    if len(ligne) > TITRE_MAX or lire_numero(ligne) not in suivants:
        return False
    # Dans une règle, on attend les exceptions avant de commencer une autre section.
    regle_en_cours = "Règle :" in contenu and "Exceptions :" not in contenu
    return not regle_en_cours and not ligne.endswith((".", ";", ",", ":"))


def se_suivent(ligne: str, suivante: str) -> bool:
    """Vérifie si deux lignes sont numérotées à la suite, comme « 1. Demander » puis « 2. Signer »."""
    numero, numero_suivant = lire_numero(ligne), lire_numero(suivante)
    if numero is None or numero_suivant is None:
        return False
    if numero[1] == 0:
        return numero_suivant == (numero[0] + 1, 0)
    return numero_suivant == (numero[0], numero[1] + 1)


def decouper_par_titres(texte: str) -> list[tuple[str, str]]:
    """Renvoie une liste (titre de section, contenu), ou une liste vide s'il n'y a aucun titre."""
    sections = [("Introduction", "")]
    dernier = (0, 0)
    lignes = texte.splitlines()
    for position, ligne in enumerate(lignes):
        titre, contenu = sections[-1]
        # Un titre est suivi de son texte. Deux lignes numérotées qui se touchent forment une liste.
        avant = lignes[position - 1] if position > 0 else ""
        apres = lignes[position + 1] if position + 1 < len(lignes) else ""
        dans_une_liste = se_suivent(avant, ligne) or se_suivent(ligne, apres)
        if not dans_une_liste and est_nouvelle_section(ligne, dernier, contenu):
            dernier = lire_numero(ligne)
            sections.append((ligne, ""))
        else:
            sections[-1] = (titre, f"{contenu}\n{ligne}".strip())

    if len(sections) == 1:
        return []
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


def trouver_public(contenu: str, categorie: str) -> str:
    """Lit le public visé dans la section, ou reprend celui du document."""
    trouve = re.search(r"^Public visé : (.+)$", contenu, flags=re.MULTILINE)
    return trouve.group(1) if trouve else categorie


def decouper_document(texte: str, fiche: dict) -> list[Document]:
    """Crée un fragment par section : la règle, le public visé et les exceptions restent ensemble."""
    texte = retirer_entete(texte, fiche)
    fragments = []
    for titre, contenu in decouper_par_titres(texte) or [("Document", texte)]:
        metadonnees = {
            "code": fiche["code"],
            "document": fiche["titre"],
            "type_document": fiche["type_document"],
            "categorie_personnel": fiche["categorie_personnel"],
            "public_vise": trouver_public(contenu, fiche["categorie_personnel"]),
            "version": fiche["version"],
            "date_effet": fiche["date_effet"],
        }
        # Une section trop longue donne plusieurs parties, avec le même public visé.
        parties = couper_texte_long(contenu)
        for numero, partie in enumerate(parties, start=1):
            section = titre if len(parties) == 1 else f"{titre} (partie {numero})"
            fragments.append(Document(page_content=partie, metadata={**metadonnees, "section": section}))
    return fragments

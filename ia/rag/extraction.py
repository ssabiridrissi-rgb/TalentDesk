"""Étape 1 : importer un fichier PDF, DOCX ou TXT et récupérer son texte."""

from pathlib import Path

from docx import Document as DocumentWord
from pypdf import PdfReader

from rag.erreurs import ErreurDocument


def lire_pdf(chemin: Path) -> str:
    """Lit un PDF page par page."""
    pages = []
    for page in PdfReader(chemin).pages:
        pages.append(page.extract_text())
    return "\n".join(pages)


def lire_docx(chemin: Path) -> str:
    """Lit les paragraphes et les tableaux d'un fichier Word, dans l'ordre du document."""
    lignes = []
    for element in DocumentWord(str(chemin)).iter_inner_content():
        if hasattr(element, "rows"):
            for ligne in element.rows:
                lignes.append(" | ".join(cellule.text for cellule in ligne.cells))
        else:
            lignes.append(element.text)
    return "\n".join(lignes)


def lire_txt(chemin: Path) -> str:
    """Lit un fichier texte en UTF-8."""
    return chemin.read_text(encoding="utf-8-sig")


LECTEURS = {".pdf": lire_pdf, ".docx": lire_docx, ".txt": lire_txt}


def extraire_texte(chemin: Path) -> str:
    """Choisit le bon lecteur selon le format et renvoie le texte."""
    lecteur = LECTEURS.get(chemin.suffix.lower())
    if lecteur is None:
        raise ErreurDocument("DOCUMENT_INVALIDE", "Format non accepté. Utilisez un fichier PDF, DOCX ou TXT.")

    try:
        texte = lecteur(chemin)
    except Exception as erreur:
        # Un fichier abîmé peut provoquer des erreurs très différentes selon son format.
        raise ErreurDocument("DOCUMENT_INVALIDE", f"Le fichier {chemin.name} est illisible.") from erreur

    if not texte.strip():
        raise ErreurDocument("DOCUMENT_INVALIDE", f"Le fichier {chemin.name} ne contient pas de texte.")
    return texte

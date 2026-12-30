"""Étape 1 : importer un fichier PDF, DOCX ou TXT et récupérer son texte."""

from pathlib import Path

from docx import Document as DocumentWord
from pypdf import PdfReader

from rag.erreurs import ErreurDocument


def lire_pdf(chemin: Path) -> str:
    """Lit un PDF page par page. Le caractère \\f sépare deux pages."""
    pages = []
    for page in PdfReader(chemin).pages:
        pages.append(page.extract_text())
    return "\f".join(pages)


def lire_contenu_word(partie) -> str:
    """Lit les paragraphes et les tableaux dans l'ordre, même un tableau dans un tableau."""
    lignes = []
    for element in partie.iter_inner_content():
        if hasattr(element, "rows"):
            for ligne in element.rows:
                cellules = [lire_contenu_word(cellule).replace("\n", " ") for cellule in ligne.cells]
                lignes.append(" | ".join(cellules))
        else:
            lignes.append(element.text)
    return "\n".join(lignes)


def lire_docx(chemin: Path) -> str:
    """Lit un fichier Word."""
    return lire_contenu_word(DocumentWord(str(chemin)))


def lire_txt(chemin: Path) -> str:
    """Lit un fichier texte en UTF-8, ou avec l'ancien codage de Windows."""
    contenu = chemin.read_bytes()
    if contenu.startswith((b"\xff\xfe", b"\xfe\xff")):
        return contenu.decode("utf-16")
    try:
        return contenu.decode("utf-8-sig")
    except UnicodeDecodeError:
        return contenu.decode("cp1252")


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
        raise ErreurDocument(
            "DOCUMENT_INVALIDE", "Ce fichier est illisible. Vérifiez qu'il s'ouvre, puis réessayez."
        ) from erreur

    if not texte.strip():
        raise ErreurDocument("DOCUMENT_INVALIDE", "Ce fichier ne contient pas de texte.")
    return texte

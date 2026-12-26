"""Crée les documents du corpus en PDF, DOCX et TXT.

Commande, depuis la racine du projet : uv run --project ia python corpus/generer_corpus.py

Les textes sont dans corpus/sources/. Les valeurs viennent de corpus/regles.json :
un texte contient {{preavis_conge_long}} et le script écrit 15 à la place.
"""

import json
import re
from pathlib import Path

from docx import Document
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate

DOSSIER = Path(__file__).parent
NOMS_MOIS = [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
]


def lire_json(nom: str) -> dict | list:
    """Lit un fichier JSON du dossier corpus."""
    return json.loads((DOSSIER / nom).read_text(encoding="utf-8"))


def ecrire_date(annee: str, mois: str, jour: str) -> str:
    """Écrit une date en français : 2026, 09, 01 devient 1er septembre 2026."""
    numero = "1er" if int(jour) == 1 else str(int(jour))
    return f"{numero} {NOMS_MOIS[int(mois) - 1]} {annee}".strip()


def preparer_valeurs(regles: dict) -> dict[str, str]:
    """Associe chaque nom de règle au texte à écrire dans les documents."""
    valeurs = {}
    for regle in regles["regles"]:
        # En français, 1.5 s'écrit 1,5.
        texte = str(regle["valeur"])
        valeurs[regle["id"]] = texte.replace(".", ",") if isinstance(regle["valeur"], float) else texte

    lignes = []
    for jour_ferie in regles["jours_feries"]:
        mois, jour = jour_ferie["date"].split("-")
        lignes.append(f"- {ecrire_date('', mois, jour)} : {jour_ferie['nom']}")
    valeurs["liste_jours_feries"] = "\n".join(lignes)
    return valeurs


def remplir_texte(texte: str, valeurs: dict[str, str]) -> str:
    """Remplace chaque {{nom}} par sa valeur. Un nom inconnu arrête le script."""
    return re.sub(r"\{\{(\w+)\}\}", lambda trouve: valeurs[trouve.group(1)], texte)


def ecrire_entete(document: dict) -> list[str]:
    """Prépare les informations affichées au début du document."""
    return [
        f"Version : {document['version']}",
        f"Date d'effet : {ecrire_date(*document['date_effet'].split('-'))}",
        f"Public visé : {document['categorie_personnel']}",
    ]


def creer_txt(chemin: Path, document: dict, texte: str) -> None:
    """Crée un document texte."""
    contenu = [document["titre"], *ecrire_entete(document), "", texte.replace("## ", "")]
    chemin.write_text("\n".join(contenu), encoding="utf-8", newline="\n")


def creer_docx(chemin: Path, document: dict, texte: str) -> None:
    """Crée un document Word avec de vrais titres."""
    word = Document()
    word.add_heading(document["titre"], level=0)
    for ligne in ecrire_entete(document):
        word.add_paragraph(ligne)
    for ligne in texte.splitlines():
        if ligne.startswith("## "):
            word.add_heading(ligne[3:], level=1)
        elif ligne:
            word.add_paragraph(ligne)
    word.save(chemin)


def creer_pdf(chemin: Path, document: dict, texte: str) -> None:
    """Crée un PDF avec un en-tête et un numéro sur chaque page."""
    styles = getSampleStyleSheet()
    normal = ParagraphStyle("normal", parent=styles["BodyText"], fontSize=11, leading=15)
    titre = ParagraphStyle("titre", parent=styles["Heading2"], keepWithNext=True)

    def decorer_page(page, _modele) -> None:
        page.setFont("Helvetica", 9)
        page.drawString(2 * cm, A4[1] - 1.2 * cm, f"{document['titre']}, version {document['version']}")
        page.drawRightString(A4[0] - 2 * cm, 1.2 * cm, f"Page {page.getPageNumber()}")

    elements = [Paragraph(document["titre"], styles["Title"])]
    for ligne in ecrire_entete(document):
        elements.append(Paragraph(ligne, normal))
    for ligne in texte.splitlines():
        if ligne.startswith("## "):
            elements.append(Paragraph(ligne[3:], titre))
        elif ligne:
            elements.append(Paragraph(ligne, normal))

    # invariant=1 : le même texte donne toujours le même fichier, ce qui évite des changements inutiles dans Git.
    modele = SimpleDocTemplate(
        str(chemin), pagesize=A4, title=document["titre"], author="TalentDesk (document fictif)", invariant=1
    )
    modele.build(elements, onFirstPage=decorer_page, onLaterPages=decorer_page)


def ecrire_tableau_regles(regles: dict) -> None:
    """Crée REGLES.md, la liste des règles à lire facilement."""
    lignes = [
        "# Toutes les règles RH",
        "",
        "Fichier créé par `generer_corpus.py` à partir de `regles.json`. Ne pas le modifier à la main.",
        "",
        "« Contrôle » : oui si le serveur doit bloquer ou appliquer la règle. Non si elle est seulement expliquée.",
        "",
        "| Règle | Valeur | Contrôle | Code d'erreur | Source |",
        "|---|---|---|---|---|",
    ]
    for regle in regles["regles"]:
        valeur = regle["valeur"]
        if isinstance(valeur, list):
            valeur = ", ".join(valeur)
        elif isinstance(valeur, dict):
            valeur = ", ".join(f"{nom} : {qui}" for nom, qui in valeur.items())
        controle = "oui" if regle["controle_serveur"] else "non"
        code = f"`{regle['code_erreur']}`" if regle["code_erreur"] else ""
        lignes.append(f"| {regle['description']} | {valeur or ''} | {controle} | {code} | {regle['source']} |")

    lignes += ["", "## Jours fériés du calendrier de démonstration", ""]
    lignes.append(preparer_valeurs(regles)["liste_jours_feries"])
    (DOSSIER / "REGLES.md").write_text("\n".join(lignes) + "\n", encoding="utf-8", newline="\n")


def generer_corpus() -> None:
    """Crée tous les documents décrits dans metadonnees.json."""
    regles = lire_json("regles.json")
    valeurs = preparer_valeurs(regles)
    createurs = {".pdf": creer_pdf, ".docx": creer_docx, ".txt": creer_txt}

    documents = lire_json("metadonnees.json")
    for document in documents:
        source = (DOSSIER / "sources" / document["source"]).read_text(encoding="utf-8")
        chemin = DOSSIER / document["fichier"]
        chemin.parent.mkdir(exist_ok=True)
        createurs[chemin.suffix](chemin, document, remplir_texte(source, valeurs))
        print(f"créé : {document['fichier']}")

    ecrire_tableau_regles(regles)
    print(f"{len(documents)} documents créés, et REGLES.md")


if __name__ == "__main__":
    generer_corpus()

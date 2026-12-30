"""Liste des documents : ceux du corpus et ceux importés depuis l'interface."""

import json
import os
import re
import unicodedata
from datetime import date
from pathlib import Path
from threading import Lock

from langchain_core.documents import Document

from configuration import DOSSIER_CORPUS, DOSSIER_IMPORTS
from rag.decoupage import decouper_document
from rag.erreurs import ErreurDocument
from rag.extraction import extraire_texte
from rag.nettoyage import nettoyer_texte

CHAMPS_OBLIGATOIRES = ("titre", "type_document", "categorie_personnel", "version", "date_effet")
TYPES_DOCUMENT = ("politique", "regle", "procedure", "guide", "note")
CATEGORIES_PERSONNEL = ("tous", "nouveaux salariés", "managers")
# Mots ignorés pour comparer deux titres : « Politique des congés » et « Politique de congés » sont le même document.
TITRE_MAX = 100
# Un seul import à la fois : deux écritures en même temps perdraient des fiches.
VERROU_IMPORT = Lock()
PETITS_MOTS = {"DE", "DES", "DU", "D", "LE", "LA", "LES", "L", "ET", "SUR", "AU", "AUX"}


def lire_fiches(dossier: Path) -> list[dict]:
    """Lit les fiches d'un dossier et ajoute le chemin complet de chaque fichier."""
    chemin = dossier / "metadonnees.json"
    if not chemin.exists():
        return []
    fiches = json.loads(chemin.read_text(encoding="utf-8"))
    return [{**fiche, "chemin": dossier / fiche["fichier"]} for fiche in fiches]


def lister_documents() -> list[dict]:
    """Renvoie toutes les fiches, sans les documents de test."""
    fiches = lire_fiches(DOSSIER_CORPUS) + lire_fiches(DOSSIER_IMPORTS)
    return [fiche for fiche in fiches if not fiche["fichier"].startswith("documents_test/")]


def choisir_en_vigueur(fiches: list[dict], jour: date) -> list[dict]:
    """Garde une seule version par document : la plus récente déjà en vigueur ce jour-là."""
    choisies: dict[str, dict] = {}
    for fiche in fiches:
        if date.fromisoformat(fiche["date_effet"]) > jour:
            continue
        actuelle = choisies.get(fiche["code"])
        ordre = (fiche["date_effet"], fiche["version"])
        if actuelle is None or ordre > (actuelle["date_effet"], actuelle["version"]):
            choisies[fiche["code"]] = fiche
    return list(choisies.values())


def creer_code(titre: str) -> str:
    """Crée un code simple à partir d'un titre : « Note d'été » devient NOTE-ETE."""
    titre = titre.replace("+", " plus ").replace("#", " diese ")
    sans_accent = unicodedata.normalize("NFKD", titre).encode("ascii", "ignore").decode()
    mots = re.findall(r"[A-Z0-9]+", sans_accent.upper())
    return "-".join(mot for mot in mots if mot not in PETITS_MOTS)


def est_date_valide(texte: str) -> bool:
    """Accepte seulement AAAA-MM-JJ : les dates sont ensuite comparées comme du texte."""
    try:
        return date.fromisoformat(texte).isoformat() == texte
    except ValueError:
        return False


def verifier_metadonnees(metadonnees: dict) -> None:
    """Refuse un import si une information manque ou est incorrecte."""
    for champ in CHAMPS_OBLIGATOIRES:
        if not metadonnees.get(champ):
            raise ErreurDocument("DOCUMENT_INVALIDE", f"L'information « {champ} » est obligatoire.")
        if champ != "version" and not isinstance(metadonnees[champ], str):
            raise ErreurDocument("DOCUMENT_INVALIDE", f"L'information « {champ} » doit être un texte.")
    # Listes fermées : une catégorie mal écrite rendrait un document de manager visible par un employé.
    if metadonnees["type_document"] not in TYPES_DOCUMENT:
        raise ErreurDocument("DOCUMENT_INVALIDE", f"Type accepté : {', '.join(TYPES_DOCUMENT)}.")
    if metadonnees["categorie_personnel"] not in CATEGORIES_PERSONNEL:
        raise ErreurDocument("DOCUMENT_INVALIDE", f"Public accepté : {', '.join(CATEGORIES_PERSONNEL)}.")
    if type(metadonnees["version"]) is not int or metadonnees["version"] < 1:
        raise ErreurDocument("DOCUMENT_INVALIDE", "La version doit être un nombre entier, à partir de 1.")
    if not est_date_valide(metadonnees["date_effet"]):
        raise ErreurDocument("DOCUMENT_INVALIDE", "La date d'effet doit être au format AAAA-MM-JJ.")
    if len(metadonnees["titre"]) > TITRE_MAX:
        raise ErreurDocument("DOCUMENT_INVALIDE", f"Le titre doit avoir {TITRE_MAX} caractères au maximum.")
    if not creer_code(metadonnees["titre"]):
        raise ErreurDocument("DOCUMENT_INVALIDE", "Le titre doit contenir des lettres ou des chiffres.")


def trouver_versions(titre: str, code: str | None) -> list[dict]:
    """Cherche les versions déjà présentes, avec le code du document choisi ou avec le titre."""
    fiches = lister_documents()
    if code:
        versions = [fiche for fiche in fiches if fiche["code"] == code]
        if not versions:
            raise ErreurDocument("DOCUMENT_INVALIDE", "Le document à remplacer n'existe pas.")
        return versions
    nouveau = creer_code(titre)
    return [fiche for fiche in fiches if nouveau in (fiche["code"], creer_code(fiche["titre"]))]


def importer_document(nom_fichier: str, contenu: bytes, metadonnees: dict, remplacer: bool = False) -> dict:
    """Ajoute un document. S'il existe déjà, il faut confirmer avec remplacer=True.

    Si le titre a changé, metadonnees["code"] indique le document remplacé.
    """
    verifier_metadonnees(metadonnees)
    with VERROU_IMPORT:
        return enregistrer_document(nom_fichier, contenu, metadonnees, remplacer)


def enregistrer_document(nom_fichier: str, contenu: bytes, metadonnees: dict, remplacer: bool) -> dict:
    """Contrôle la version, garde le fichier et ajoute sa fiche au registre."""
    versions = trouver_versions(metadonnees["titre"], metadonnees.get("code"))
    if versions and not remplacer:
        raise ErreurDocument(
            "DOCUMENT_EXISTANT", f"« {versions[0]['titre']} » existe déjà. Confirmez pour ajouter cette version."
        )
    if any(fiche["version"] >= metadonnees["version"] for fiche in versions):
        raise ErreurDocument("DOCUMENT_INVALIDE", "La version doit être plus grande que celle du document présent.")

    # Une version future déjà prévue n'empêche pas de corriger la version actuelle.
    actuelles = choisir_en_vigueur(versions, date.today())
    if any(fiche["date_effet"] > metadonnees["date_effet"] for fiche in actuelles):
        raise ErreurDocument("DOCUMENT_INVALIDE", "La date d'effet doit être après celle de la version présente.")

    # Le nom du fichier est créé par nous : le nom envoyé pourrait contenir un chemin dangereux.
    code = versions[0]["code"] if versions else creer_code(metadonnees["titre"])
    fichier = f"{code}-v{metadonnees['version']}{Path(nom_fichier).suffix.lower()}"
    fiche = {"code": code, **{champ: metadonnees[champ] for champ in CHAMPS_OBLIGATOIRES}, "fichier": fichier}

    DOSSIER_IMPORTS.mkdir(parents=True, exist_ok=True)
    chemin = DOSSIER_IMPORTS / fichier
    chemin.write_bytes(contenu)
    try:
        preparer_fragments({**fiche, "chemin": chemin})
    except ErreurDocument:
        chemin.unlink()
        raise

    registre = DOSSIER_IMPORTS / "metadonnees.json"
    fiches = json.loads(registre.read_text(encoding="utf-8")) if registre.exists() else []
    ecrire_registre(registre, [*fiches, fiche])
    return fiche


def ecrire_registre(registre: Path, fiches: list[dict]) -> None:
    """Écrit dans un fichier provisoire, puis le met en place : le registre n'est jamais à moitié écrit."""
    provisoire = registre.with_suffix(".tmp")
    provisoire.write_text(json.dumps(fiches, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(provisoire, registre)


def preparer_fragments(fiche: dict) -> list[Document]:
    """Enchaîne extraction, nettoyage et découpage pour un document."""
    texte = extraire_texte(fiche["chemin"])
    texte = nettoyer_texte(texte, est_pdf=fiche["chemin"].suffix.lower() == ".pdf")
    fragments = [fragment for fragment in decouper_document(texte, fiche) if fragment.page_content]
    if not fragments:
        raise ErreurDocument("DOCUMENT_INVALIDE", f"Le document « {fiche['titre']} » ne contient aucune règle.")
    return fragments

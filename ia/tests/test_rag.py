"""Vérifie le RAG : extraction, découpage, versions, import et recherche (lot A1)."""

import json
from datetime import date
from functools import lru_cache
from pathlib import Path

import numpy as np
import pytest
from docx import Document as DocumentWord
from reportlab.pdfgen.canvas import Canvas

from rag import catalogue, indexation
from rag.catalogue import choisir_en_vigueur, importer_document, lister_documents, preparer_fragments
from rag.embeddings import LONGUEUR_MAX, charger_embeddings
from rag.erreurs import ErreurDocument
from rag.extraction import extraire_texte
from rag.indexation import ajouter_contexte, indexer_corpus, ouvrir_index
from rag.nettoyage import nettoyer_texte
from rag.recherche import construire_contexte, lister_sources, rechercher

JOUR = date(2026, 12, 26)
FICHE = {
    "titre": "Note d'été",
    "type_document": "note",
    "categorie_personnel": "tous",
    "version": 1,
    "date_effet": "2026-06-01",
}


@pytest.fixture(autouse=True)
def dossiers_temporaires(tmp_path, monkeypatch):
    """Chaque test a ses propres dossiers : les vraies données ne sont jamais modifiées."""
    monkeypatch.setattr(catalogue, "DOSSIER_IMPORTS", tmp_path / "imports")


@pytest.fixture(scope="module")
def index(tmp_path_factory):
    """Crée un vrai index ChromaDB dans un dossier temporaire."""
    ancien = indexation.CHROMA_DOSSIER
    indexation.CHROMA_DOSSIER = tmp_path_factory.mktemp("chroma")
    ouvrir_index.cache_clear()
    indexer_corpus(JOUR)
    yield ouvrir_index()
    indexation.CHROMA_DOSSIER = ancien
    ouvrir_index.cache_clear()


# Extraction et nettoyage


@pytest.mark.parametrize(
    ("nom", "contenu"), [("a.exe", b"x"), ("a.pdf", b"faux"), ("a.docx", b"faux"), ("a.txt", b" ")]
)
def test_un_fichier_inutilisable_donne_une_erreur_claire(tmp_path: Path, nom: str, contenu: bytes) -> None:
    (tmp_path / nom).write_bytes(contenu)
    with pytest.raises(ErreurDocument) as erreur:
        extraire_texte(tmp_path / nom)
    assert erreur.value.code == "DOCUMENT_INVALIDE"


def test_un_pdf_sans_texte_est_refuse(tmp_path: Path) -> None:
    page = Canvas(str(tmp_path / "scan.pdf"))
    page.rect(10, 10, 50, 50)
    page.save()
    with pytest.raises(ErreurDocument):
        extraire_texte(tmp_path / "scan.pdf")


def test_les_tableaux_word_sont_lus(tmp_path: Path) -> None:
    word = DocumentWord()
    tableau = word.add_table(rows=1, cols=2)
    tableau.cell(0, 0).text = "Hôtel"
    tableau.cell(0, 1).text = "900 dirhams"
    word.save(tmp_path / "t.docx")
    assert "Hôtel | 900 dirhams" in extraire_texte(tmp_path / "t.docx")


def test_le_nettoyage_garde_le_texte_utile() -> None:
    brut = "Titre long\nPage 1\nUne phrase\ncoupée en   deux.\nDernière ligne utile\nPage 2\nTitre long\nPage 3\nFin."
    assert nettoyer_texte(brut, est_pdf=True) == "Une phrase coupée en deux.\nDernière ligne utile Fin."


# Découpage


def test_chaque_fragment_du_corpus_est_complet() -> None:
    decoupeur = charger_embeddings().decoupeur
    for fiche in lister_documents():
        source = (catalogue.DOSSIER_CORPUS / "sources" / fiche["source"]).read_text(encoding="utf-8")
        fragments = preparer_fragments(fiche)
        assert len(fragments) == source.count("## ")
        for fragment in fragments:
            for etiquette in ("Règle : ", "Public visé : ", "Exceptions : "):
                assert fragment.page_content.count(etiquette) == 1
            assert "Page " not in fragment.page_content
            # Un texte trop long serait coupé par le modèle d'embeddings.
            texte = "passage: " + ajouter_contexte(fragment).page_content
            assert len(decoupeur.encode(texte).ids) < LONGUEUR_MAX


def test_le_preavis_a_toutes_ses_metadonnees() -> None:
    fiche = next(f for f in lister_documents() if f["code"] == "POL-CONGES" and f["version"] == 2)
    fragment = preparer_fragments(fiche)[4]
    assert fragment.metadata == {
        "code": "POL-CONGES",
        "document": "Politique de congés",
        "type_document": "politique",
        "categorie_personnel": "tous",
        "public_vise": "tous les salariés, pour le congé annuel et le congé sans solde.",
        "version": 2,
        "date_effet": "2026-09-01",
        "section": "5. Préavis à respecter",
    }


def test_un_document_sans_titre_garde_tout_son_texte(tmp_path: Path) -> None:
    phrases = [f"Phrase numéro {n} de la note interne." for n in range(100)]
    (tmp_path / "n.txt").write_text("\n".join(phrases), encoding="utf-8")
    fragments = preparer_fragments({**FICHE, "code": "N", "chemin": tmp_path / "n.txt"})
    assert len(fragments) > 1
    assert "\n".join(f.page_content for f in fragments) == "\n".join(phrases)


def test_le_texte_avant_le_premier_titre_est_garde(tmp_path: Path) -> None:
    (tmp_path / "n.txt").write_text("Note d'été\nVersion : 1\nTexte utile.\n1. Titre\nSuite.", encoding="utf-8")
    fragments = preparer_fragments({**FICHE, "code": "N", "chemin": tmp_path / "n.txt"})
    assert [(f.metadata["section"], f.page_content) for f in fragments] == [
        ("Introduction", "Texte utile."),
        ("1. Titre", "Suite."),
    ]


@pytest.mark.parametrize("contenu", ["mot " * 3000, "1. Règle\n" + "Une phrase courte.\n" * 600])
def test_un_texte_trop_long_est_coupe_sans_perte(tmp_path: Path, contenu: str) -> None:
    (tmp_path / "n.txt").write_text(contenu, encoding="utf-8")
    fragments = preparer_fragments({**FICHE, "code": "N", "chemin": tmp_path / "n.txt"})
    decoupeur = charger_embeddings().decoupeur
    assert all(
        len(decoupeur.encode("passage: " + ajouter_contexte(f).page_content).ids) < LONGUEUR_MAX for f in fragments
    )
    mots = " ".join(f.page_content for f in fragments).split()
    assert mots == contenu.replace("1. Règle\n", "").split()


# Versions


@pytest.mark.parametrize(("jour", "version"), [(date(2026, 8, 31), 1), (date(2026, 9, 1), 2), (JOUR, 2)])
def test_la_version_depend_de_la_date_d_effet(jour: date, version: int) -> None:
    conges = [f for f in choisir_en_vigueur(lister_documents(), jour) if f["code"] == "POL-CONGES"]
    assert [f["version"] for f in conges] == [version]


# Import


def test_un_import_demande_confirmation_avant_remplacement() -> None:
    nouvelle = {**FICHE, "titre": "Politique de congés", "version": 3}
    with pytest.raises(ErreurDocument) as erreur:
        importer_document("conges.txt", b"1. Titre\nTexte.", nouvelle)
    assert erreur.value.code == "DOCUMENT_EXISTANT"

    fiche = importer_document(
        "conges.txt", b"1. Titre\nTexte.", {**nouvelle, "date_effet": "2026-12-01"}, remplacer=True
    )
    assert fiche["code"] == "POL-CONGES"
    en_vigueur = {f["code"]: f["version"] for f in choisir_en_vigueur(lister_documents(), JOUR)}
    assert en_vigueur["POL-CONGES"] == 3


@pytest.mark.parametrize(
    "erreur",
    [
        {"titre": ""},
        {"titre": "!!!"},
        {"titre": ["a"]},
        {"version": 0},
        {"version": "2"},
        {"version": True},
        {"date_effet": "01/06/2026"},
        {"categorie_personnel": "manager"},
        {"type_document": "roman"},
        {"code": "INCONNU"},
    ],
)
def test_des_metadonnees_incorrectes_sont_refusees(erreur: dict) -> None:
    with pytest.raises(ErreurDocument):
        importer_document("a.txt", b"Texte.", {**FICHE, **erreur})
    assert not catalogue.DOSSIER_IMPORTS.exists()


@pytest.mark.parametrize("titre", ["Politique des congés", "politique de conges", "POL CONGES"])
def test_un_titre_presque_identique_est_le_meme_document(titre: str) -> None:
    with pytest.raises(ErreurDocument) as erreur:
        importer_document("c.txt", b"Texte.", {**FICHE, "titre": titre, "version": 3})
    assert erreur.value.code == "DOCUMENT_EXISTANT"


def test_un_document_renomme_peut_remplacer_l_ancien() -> None:
    nouvelle = {**FICHE, "titre": "Règles des absences", "code": "POL-CONGES", "version": 3, "date_effet": "2026-12-01"}
    assert importer_document("c.txt", b"Texte.", nouvelle, remplacer=True)["code"] == "POL-CONGES"


def test_une_nouvelle_version_ne_peut_pas_etre_plus_ancienne() -> None:
    nouvelle = {**FICHE, "titre": "Politique de congés", "version": 3, "date_effet": "2026-01-01"}
    with pytest.raises(ErreurDocument, match="date d'effet"):
        importer_document("c.txt", b"Texte.", nouvelle, remplacer=True)


def test_un_import_illisible_ne_laisse_aucune_trace() -> None:
    with pytest.raises(ErreurDocument):
        importer_document("a.pdf", b"faux", FICHE)
    assert list(catalogue.DOSSIER_IMPORTS.iterdir()) == []


def test_le_nom_envoye_ne_choisit_pas_le_dossier() -> None:
    fiche = importer_document("../../pirate.txt", b"Texte.", FICHE)
    assert fiche["fichier"] == "NOTE-ETE-v1.txt"
    assert (catalogue.DOSSIER_IMPORTS / fiche["fichier"]).exists()


# Embeddings, index et recherche


def test_la_recherche_trouve_les_bonnes_regles(index) -> None:
    questions = json.loads((Path(__file__).parent / "questions_rag.json").read_text(encoding="utf-8"))
    trouvees = 0
    for attendu in questions:
        for fragment, _score in rechercher(attendu["question"]):
            infos = fragment.metadata
            if infos["document"] == attendu["document"] and infos["section"].startswith(f"{attendu['section']}. "):
                trouvees += 1
    assert trouvees >= 28, f"{trouvees} bonnes réponses sur {len(questions)}"


def test_le_preavis_vient_de_la_politique_en_vigueur(index) -> None:
    passages = rechercher("Quel préavis faut-il respecter pour poser une semaine de congé ?")
    source = lister_sources(passages)[0]
    assert (source["document"], source["section"]) == ("Politique de congés", "5. Préavis à respecter")
    assert (source["version"], source["date_effet"]) == (2, "2026-09-01")
    assert source["extrait"].startswith("Règle : ")
    assert "date d'effet 2026-09-01" in construire_contexte(passages)


def test_une_comparaison_recoit_les_deux_regles(index) -> None:
    passages = rechercher("Quelle est la différence entre un congé exceptionnel et un congé sans solde ?")
    sections = {f.metadata["section"] for f, _ in passages if f.metadata["document"] == "Politique de congés"}
    assert {"11. Congé exceptionnel", "12. Congé sans solde"} <= sections


def test_l_ancienne_version_n_est_pas_dans_l_index(index) -> None:
    fiches = index.get(include=["metadatas"])["metadatas"]
    assert {f["version"] for f in fiches if f["code"] == "POL-CONGES"} == {2}


def test_le_guide_du_manager_est_reserve(index) -> None:
    question = "Dans quel délai le manager doit-il répondre à une demande ?"
    assert "Guide du manager" not in {f.metadata["document"] for f, _ in rechercher(question, role="employe")}
    assert rechercher(question, role="manager")[0][0].metadata["document"] == "Guide du manager"


def test_le_score_est_une_similarite_cosinus(index) -> None:
    question = "Combien de jours de télétravail par semaine ?"
    fragment, score = rechercher(question)[0]
    modele = charger_embeddings()
    attendu = np.dot(modele.embed_query(question), modele.embed_documents([fragment.page_content])[0])
    assert score == pytest.approx(attendu, abs=1e-3)


def test_reindexer_ajoute_un_import_puis_retire_l_ancienne_version(index) -> None:
    avant = len(index.get(include=[])["ids"])
    importer_document("note.txt", "1. Parking\nLe parking ouvre à 7 heures.".encode(), FICHE)
    indexer_corpus(JOUR)
    assert "7 heures" in rechercher("À quelle heure ouvre le parking ?")[0][0].page_content

    importer_document(
        "note.txt", "1. Parking\nLe parking ouvre à 6 heures.".encode(), {**FICHE, "version": 2}, remplacer=True
    )
    resultat = indexer_corpus(JOUR)
    assert resultat["fragments"] == len(index.get(include=[])["ids"]) == avant + 1
    assert "6 heures" in rechercher("À quelle heure ouvre le parking ?")[0][0].page_content


def test_aucun_passage_n_est_perdu_apres_plusieurs_reindexations(index, monkeypatch) -> None:
    importer_document("note.txt", "1. Parking\nLe parking ouvre à 7 heures.".encode(), FICHE)
    # Les textes ne changent pas : leurs vecteurs sont calculés une seule fois, pour un test plus rapide.
    calculer_vecteurs = charger_embeddings().embed_documents
    calculer = lru_cache(maxsize=None)(lambda textes: calculer_vecteurs(list(textes)))
    monkeypatch.setattr(charger_embeddings(), "embed_documents", lambda textes: calculer(tuple(textes)))
    for _ in range(8):
        indexer_corpus(JOUR)
        assert "7 heures" in rechercher("À quelle heure ouvre le parking ?")[0][0].page_content

"""Étape 2 : supprimer ce qui gêne la recherche et réparer les lignes coupées."""

import re
import unicodedata

# Exemples : « 2. Préavis » et « 2.1 Cas particulier ».
TITRE_SECTION = re.compile(r"^(\d{1,2})\.(\d{1,2}\.?)? \S")
# Exemples : « Page 2 », « Page 2/5 », « Page 2 sur 5 », « 2 / 5 », « - 2 - », « 2 », « TalentDesk - Page 2/5 ».
# Un navigateur ajoute aussi la date, l'heure et le titre, puis l'adresse et « 2/5 », sur une ou deux lignes.
NUMERO_PAGE = re.compile(
    r"^(\d{2}/\d{2}/\d{4},? \d{2}:\d{2} .*"
    r"|.{0,60}\bPage \d+( ?(/|sur|de) ?\d+)?|\d+ ?/ ?\d+|- ?\d+ ?-|\d+)$",
    re.IGNORECASE,
)
# Une ligne de sommaire : « 2. Préavis ........ 4 ». Elle ne contient aucune règle.
LIGNE_SOMMAIRE = re.compile(r"\.{5} ?\d*$")
# Une ligne qui commence ainsi ne continue jamais la ligne d'avant.
DEBUT_DE_LIGNE = re.compile(
    r"^(\d{1,2}\.(\d{1,2}\.?)? \S|Règle :|Public visé :|Exceptions :|Version :|Date d'effet :|- )"
)


def simplifier_lignes(texte: str) -> list[str]:
    """Répare les lettres collées, réduit les espaces et retire les lignes vides et le sommaire."""
    # Beaucoup de PDF écrivent « fi » ou « fl » avec un seul caractère spécial.
    texte = unicodedata.normalize("NFKC", texte)
    lignes = []
    for ligne in texte.splitlines():
        ligne = re.sub(r"\s+", " ", ligne).strip()
        if ligne and not LIGNE_SOMMAIRE.search(ligne):
            lignes.append(ligne)
    return lignes


def est_un_numero_de_page(ligne: str) -> bool:
    """Reconnaît un numéro de page, ou une adresse suivie de « 2/5 » ajoutée par un navigateur."""
    mots = ligne.split()
    adresse = len(mots) > 1 and "://" in mots[-2] and re.fullmatch(r"\d+/\d+", mots[-1])
    return bool(adresse or NUMERO_PAGE.match(ligne))


def supprimer_numeros(page: list[str]) -> list[str]:
    """Retire un numéro de page, seulement dans les deux premières et les deux dernières lignes."""
    gardees = []
    for position, ligne in enumerate(page):
        au_bord = position < 2 or position >= len(page) - 2
        if not (au_bord and est_un_numero_de_page(ligne)):
            gardees.append(ligne)
    return gardees


def supprimer_repetition(pages: list[list[str]], position: int) -> None:
    """Retire une première (0) ou dernière (-1) ligne répétée sur plusieurs pages : c'est un en-tête."""
    bords = [page[position] for page in pages if page]
    for page in pages:
        if not page:
            continue
        ligne = page[position]
        # Une phrase terminée ou une ligne de règle est du vrai texte, même si elle se répète.
        est_du_texte = ligne.endswith((".", "!", "?")) or DEBUT_DE_LIGNE.match(ligne)
        if bords.count(ligne) >= 2 and not est_du_texte:
            page.pop(position)


def recoller_lignes(lignes: list[str]) -> list[str]:
    """Recolle les phrases qu'un PDF a coupées en fin de ligne."""
    recollees: list[str] = []
    for ligne in lignes:
        # Après un titre ou une phrase terminée, on commence une nouvelle ligne.
        precedente = recollees[-1] if recollees else "."
        terminee = precedente.endswith((".", "!", "?")) or TITRE_SECTION.match(precedente)
        if not terminee and not DEBUT_DE_LIGNE.match(ligne):
            recollees[-1] += " " + ligne
        else:
            recollees.append(ligne)
    return recollees


def nettoyer_texte(texte: str, est_pdf: bool = False) -> str:
    """Renvoie un texte propre, avec une ligne par paragraphe."""
    if not est_pdf:
        return "\n".join(simplifier_lignes(texte))

    # L'extraction met le caractère \f entre deux pages.
    pages = [supprimer_numeros(simplifier_lignes(page)) for page in texte.split("\f")]
    supprimer_repetition(pages, 0)
    supprimer_repetition(pages, -1)
    lignes = [ligne for page in pages for ligne in page]
    return "\n".join(recoller_lignes(lignes))

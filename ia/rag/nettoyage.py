"""Étape 2 : supprimer ce qui gêne la recherche et réparer les lignes coupées."""

import re

TITRE_SECTION = re.compile(r"^\d+\. \S")
NUMERO_PAGE = re.compile(r"^(Page \d+( ?(/|sur) ?\d+)?|\d+ ?/ ?\d+)$", re.IGNORECASE)
# Une ligne qui commence ainsi ne continue jamais la ligne d'avant.
DEBUT_DE_LIGNE = re.compile(r"^(\d+\. \S|Règle :|Public visé :|Exceptions :|Version :|Date d'effet :|- )")


def supprimer_entetes(lignes: list[str]) -> list[str]:
    """Retire les numéros de page et les en-têtes répétés juste avant eux."""
    voisines = [lignes[i - 1] for i in range(1, len(lignes)) if NUMERO_PAGE.match(lignes[i])]
    gardees = []
    for ligne in lignes:
        # Une ligne vue une seule fois près d'un numéro peut être du vrai texte : on la garde.
        est_entete = voisines.count(ligne) >= 2
        if not NUMERO_PAGE.match(ligne) and not est_entete:
            gardees.append(ligne)
    return gardees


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
    lignes = []
    for ligne in texte.splitlines():
        # Plusieurs espaces, tabulations ou espaces insécables deviennent un seul espace.
        ligne = re.sub(r"\s+", " ", ligne).strip()
        if ligne:
            lignes.append(ligne)

    if est_pdf:
        lignes = recoller_lignes(supprimer_entetes(lignes))
    return "\n".join(lignes)

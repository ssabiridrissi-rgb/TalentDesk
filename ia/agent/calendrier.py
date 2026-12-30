"""Dates calculées par le code. Un modèle de langage se trompe souvent sur « la semaine prochaine »."""

import re
from datetime import date, timedelta

JOURS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")
MOIS = tuple("janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split())


def ecrire_date(jour: date) -> str:
    """Écrit une date en français : « lundi 5 avril 2027 »."""
    numero = "1er" if jour.day == 1 else str(jour.day)
    return f"{JOURS[jour.weekday()]} {numero} {MOIS[jour.month - 1]} {jour.year}"


def mois_complets(date_embauche: str, jour: date) -> int:
    """Calcule l'ancienneté en mois complets."""
    debut = date.fromisoformat(date_embauche)
    mois = (jour.year - debut.year) * 12 + jour.month - debut.month
    return mois if jour.day >= debut.day else mois - 1


def ecrire_anciennete(mois: int) -> str:
    """Écrit une ancienneté : 62 donne « 5 ans et 2 mois (62 mois) »."""
    if mois < 12:
        return f"{mois} mois"
    return f"{mois // 12} an(s) et {mois % 12} mois ({mois} mois)"


def choisir_annee(dates: list[str], message: str, aujourdhui: date) -> list[str]:
    """Corrige l'année quand l'employé ne l'a pas écrite : « le 5 avril » est toujours le prochain 5 avril.

    Une date passée depuis moins d'une semaine est gardée : l'employé parle peut-être d'hier.
    """
    try:
        jours = [date.fromisoformat(texte) for texte in dates]
    except ValueError:
        return dates
    if not jours or re.search(r"\b20\d\d\b", message):
        return dates
    while max(jours) < aujourdhui - timedelta(days=7):
        jours = [ajouter_un_an(jour) for jour in jours]
    return [jour.isoformat() for jour in jours]


def ajouter_un_an(jour: date) -> date:
    """Renvoie le même jour un an après. Le 29 février devient le 28."""
    try:
        return jour.replace(year=jour.year + 1)
    except ValueError:
        return jour.replace(year=jour.year + 1, day=28)


def premier_du_mois(jour: date, decalage: int) -> date:
    """Renvoie le premier jour d'un mois : 0 pour ce mois, 1 pour le mois prochain."""
    mois = jour.month - 1 + decalage
    return date(jour.year + mois // 12, mois % 12 + 1, 1)


def ecrire_mois(jour: date) -> str:
    """Écrit un mois et son année : « avril 2027 »."""
    return f"{MOIS[jour.month - 1]} {jour.year}"


def ecrire_semaine(lundi: date) -> str:
    """Écrit les dates du lundi au vendredi."""
    return ", ".join(f"{JOURS[n]} {lundi + timedelta(days=n)}" for n in range(5))


def decrire_calendrier(jour: date) -> str:
    """Prépare les périodes utiles pour comprendre une date écrite en français."""
    lundi = jour - timedelta(days=jour.weekday())
    un_jour = timedelta(days=1)
    mois_prochain, mois_suivant = premier_du_mois(jour, 1), premier_du_mois(jour, 2)
    fin_trimestre = premier_du_mois(jour, 3 - (jour.month - 1) % 3) - un_jour
    return "\n".join(
        [
            f"Aujourd'hui : {ecrire_date(jour)} ({jour}).",
            f"Cette semaine : {ecrire_semaine(lundi)}.",
            f"La semaine prochaine : {ecrire_semaine(lundi + timedelta(days=7))}.",
            f"Le mois prochain : du {mois_prochain} au {mois_suivant - un_jour}.",
            f"Ce trimestre : jusqu'au {fin_trimestre}.",
            f"Sans année écrite : {', '.join(ecrire_mois(premier_du_mois(jour, n)) for n in range(12))}.",
        ]
    )

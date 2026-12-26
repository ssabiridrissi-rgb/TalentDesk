"""Calculs de dates : jours travaillés et ancienneté."""

from datetime import date, timedelta

from regles_rh.erreurs import ErreurRH

# Une période plus longue vient d'une erreur de saisie.
PERIODE_MAX = 366


def lire_date(texte: str) -> date:
    """Transforme AAAA-MM-JJ en date."""
    try:
        return date.fromisoformat(texte)
    except ValueError as erreur:
        raise ErreurRH("DATES_INVALIDES", f"La date « {texte} » n'est pas valide. Format : AAAA-MM-JJ.") from erreur


def est_travaille(jour: date, feries: set[str]) -> bool:
    """Un jour compte du lundi au vendredi, sauf s'il est férié. `feries` contient des « MM-JJ »."""
    return jour.weekday() < 5 and jour.strftime("%m-%d") not in feries


def lister_jours(debut: date, fin: date, feries: set[str]) -> list[date]:
    """Renvoie les jours décomptés entre deux dates comprises."""
    if fin < debut:
        raise ErreurRH("DATES_INVALIDES", "La date de fin est avant la date de début.")
    if (fin - debut).days > PERIODE_MAX:
        raise ErreurRH("DATES_INVALIDES", "La période dépasse un an. Vérifiez les dates.")
    jours = [debut + timedelta(days=n) for n in range((fin - debut).days + 1)]
    return [jour for jour in jours if est_travaille(jour, feries)]


def mois_complets(date_embauche: date, jour: date) -> int:
    """Calcule l'ancienneté en mois complets."""
    mois = (jour.year - date_embauche.year) * 12 + jour.month - date_embauche.month
    return mois if jour.day >= date_embauche.day else mois - 1

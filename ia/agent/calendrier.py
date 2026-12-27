"""Dates calculées par le code. Un modèle de langage se trompe souvent sur « la semaine prochaine »."""

import re
from datetime import date, timedelta

JOURS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")
MOIS = tuple("janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split())
JOUR_NOMME = re.compile(rf"\b({'|'.join(JOURS)})s?\b", re.I)
SEMAINE_CITEE = re.compile(
    rf"semaine du (?:lundi )?(\d{{1,2}})(?:er)?(?:/(\d{{1,2}})| ({'|'.join(MOIS)}))(?:[/ ](20\d\d))?", re.I
)
NOMBRES = {"un": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5}
DECALAGE = re.compile(rf"\b({'|'.join(NOMBRES)}|\d) jours? plus (tôt|tard)\b", re.I)
PARLE_DU_DEPART = re.compile(r"\b(pars|part|partir|partais|départ|commence|commencer|début)\b", re.I)
PARLE_DU_RETOUR = re.compile(r"\b(reviens|revient|revenir|revenais|rentre|rentrer|retour|reprends|finis|fin)\b", re.I)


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


def donne_tous_les_jours(phrase: str) -> bool:
    """Dit si la phrase nomme les jours et la semaine : il n'y a alors rien à redemander."""
    semaine = SEMAINE_CITEE.search(phrase) or re.search(r"semaine prochaine|cette semaine", phrase, re.I)
    # « Deux jours et le vendredi » ne dit pas quels sont les deux jours.
    nombre = re.search(r"\b(un|une|deux|trois|quatre|\d) (jour|journée)", phrase, re.I)
    return bool(semaine and JOUR_NOMME.search(SEMAINE_CITEE.sub("", phrase)) and not nombre)


def corriger_jours(dates: list[str], message: str, contexte: str = "") -> list[str]:
    """Replace les dates sur les jours nommés par l'employé : le modèle décale parfois « mardi » au mercredi.

    message : la dernière phrase de l'employé. contexte : sa demande de départ, quand il répond à une question.
    Une date est juste si son jour est nommé (« mardi ») ou son numéro écrit (« le 19 »).
    """
    try:
        jours = sorted({date.fromisoformat(texte) for texte in dates})
    except ValueError:
        return dates
    phrase = f"{contexte} {message}".lower()
    numeros = {int(numero) for numero in re.findall(r"\b(\d{1,2})(?:er)?\b", SEMAINE_CITEE.sub("", phrase))}
    nommes = {JOURS.index(nom.lower()) for nom in JOUR_NOMME.findall(phrase)}
    if all(jour.weekday() in nommes or jour.day in numeros for jour in jours):
        return dates
    voulus = sorted({JOURS.index(nom.lower()) for nom in JOUR_NOMME.findall(message)})
    lundis = {jour - timedelta(days=jour.weekday()) for jour in jours}
    # Sans correspondance simple, on garde les dates : l'employé les relit avant de confirmer.
    if len(voulus) != len(jours) or len(lundis) != 1 or re.search(r"\b(sauf|pas)\b", message, re.I):
        return dates
    lundi = lundis.pop()
    justes = {jour.isoformat(): (lundi + timedelta(days=n)).isoformat() for jour, n in zip(jours, voulus, strict=True)}
    return [justes[texte] for texte in dates]


def decaler_periode(debut: date, fin: date, phrase: str) -> tuple[date, date] | None:
    """Change une période avec « si je pars un jour plus tôt » ou « si je reviens deux jours plus tard ».

    Les samedis et dimanches sont sautés : partir un jour avant le lundi, c'est partir le vendredi.
    """
    trouve = DECALAGE.search(phrase)
    depart, retour = PARLE_DU_DEPART.search(phrase), PARLE_DU_RETOUR.search(phrase)
    if not trouve or bool(depart) == bool(retour):
        return None
    texte, sens = trouve.groups()
    reste = NOMBRES.get(texte.lower()) or int(texte)
    pas = timedelta(days=-1 if sens.lower() == "tôt" else 1)
    jour = debut if depart else fin
    while reste:
        jour += pas
        reste -= jour.weekday() < 5
    debut, fin = (jour, fin) if depart else (debut, jour)
    return (debut, fin) if debut <= fin else None


def trouver_semaine(phrase: str, aujourdhui: date) -> date | None:
    """Trouve le lundi de « la semaine du 18/01/2027 » ou de « la semaine du 5 avril »."""
    trouve = SEMAINE_CITEE.search(phrase)
    if not trouve:
        return None
    numero, mois, nom, annee = trouve.groups()
    try:
        jour = date(int(annee or aujourdhui.year), int(mois) if mois else MOIS.index(nom.lower()) + 1, int(numero))
    except ValueError:
        return None
    lundi = jour - timedelta(days=jour.weekday())
    if not annee and lundi + timedelta(days=6) < aujourdhui:
        jour = ajouter_un_an(jour)
        lundi = jour - timedelta(days=jour.weekday())
    return lundi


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

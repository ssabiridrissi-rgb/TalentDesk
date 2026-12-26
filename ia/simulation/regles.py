"""Contrôles RH du serveur simulé. Les valeurs viennent de corpus/regles.json."""

import json
from datetime import date, timedelta

from agent.calendrier import mois_complets
from configuration import DOSSIER_CORPUS

CONTENU = json.loads((DOSSIER_CORPUS / "regles.json").read_text(encoding="utf-8"))
REGLES = {regle["id"]: regle["valeur"] for regle in CONTENU["regles"]}
JOURS_FERIES = {jour["date"] for jour in CONTENU["jours_feries"]}

STATUTS_ACTIFS = ("en_attente", "validee")


class ErreurRH(Exception):
    """Erreur prévue par le contrat, avec un code et un message."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def lire_date(texte: str) -> date:
    """Transforme AAAA-MM-JJ en date."""
    try:
        return date.fromisoformat(texte)
    except ValueError as erreur:
        raise ErreurRH("DATES_INVALIDES", f"La date « {texte} » n'est pas valide. Format : AAAA-MM-JJ.") from erreur


def est_travaille(jour: date) -> bool:
    """Un jour compte du lundi au vendredi, sauf s'il est férié."""
    return jour.weekday() < 5 and jour.strftime("%m-%d") not in JOURS_FERIES


def lister_jours(debut: date, fin: date) -> list[date]:
    """Renvoie les jours décomptés entre deux dates comprises."""
    if fin < debut:
        raise ErreurRH("DATES_INVALIDES", "La date de fin est avant la date de début.")
    jours = [debut + timedelta(days=n) for n in range((fin - debut).days + 1)]
    return [jour for jour in jours if est_travaille(jour)]


def jours_occupes(demandes: list[dict], types: tuple[str, ...]) -> set[date]:
    """Renvoie les jours déjà pris par les demandes actives de ces types."""
    jours: set[date] = set()
    for demande in demandes:
        if demande["type"] in types and demande["statut"] in STATUTS_ACTIFS:
            jours.update(date.fromisoformat(jour) for jour in demande["jours"])
    return jours


def controler_conge(employe: dict, demandes: list[dict], sous_type: str, jours: list[date], motif: str) -> list[dict]:
    """Renvoie toutes les règles non respectées par un congé."""
    anomalies = []

    def signaler(code: str, message: str) -> None:
        anomalies.append({"code": code, "message": message})

    aujourdhui = date.today()
    nombre = len(jours)
    if sous_type not in REGLES["conges_sans_preavis"]:
        long = nombre >= REGLES["seuil_preavis_long"]
        preavis = REGLES["preavis_conge_long"] if long else REGLES["preavis_conge_court"]
        delai = (jours[0] - aujourdhui).days
        if delai < preavis:
            signaler(
                "PREAVIS_NON_RESPECTE", f"Il faut {preavis} jours de préavis. Le congé commence dans {delai} jours."
            )
    if jours_occupes(demandes, ("conge", "teletravail", "formation")) & set(jours):
        signaler("CHEVAUCHEMENT", "Une autre demande existe déjà sur au moins un de ces jours.")

    if sous_type == "annuel" and solde_disponible(employe, demandes) < nombre:
        disponible = solde_disponible(employe, demandes)
        signaler(
            "SOLDE_INSUFFISANT", f"La demande compte {nombre} jours, mais il reste {disponible} jours disponibles."
        )
    if sous_type == "exceptionnel" and nombre > REGLES["conge_exceptionnel_max"]:
        signaler("NON_ELIGIBLE", f"Un congé exceptionnel dure {REGLES['conge_exceptionnel_max']} jours au maximum.")
    if sous_type == "sans_solde":
        mois = mois_complets(employe["date_embauche"], aujourdhui)
        if employe["type_contrat"] not in REGLES["conge_sans_solde_contrats"]:
            signaler("NON_ELIGIBLE", "Un employé en CDD ne peut pas demander de congé sans solde.")
        if mois < REGLES["conge_sans_solde_anciennete"]:
            signaler("NON_ELIGIBLE", f"Il faut {REGLES['conge_sans_solde_anciennete']} mois d'ancienneté.")
        if nombre > REGLES["conge_sans_solde_max"]:
            signaler("NON_ELIGIBLE", f"Un congé sans solde dure {REGLES['conge_sans_solde_max']} jours au maximum.")
        if not motif:
            signaler("MOTIF_REQUIS", "Un congé sans solde demande un motif.")
    return anomalies


def controler_teletravail(employe: dict, demandes: list[dict], jours: list[date]) -> list[dict]:
    """Renvoie toutes les règles non respectées par une demande de télétravail."""
    anomalies = []
    mois = mois_complets(employe["date_embauche"], date.today())
    if mois < REGLES["teletravail_anciennete"]:
        message = (
            f"Le télétravail demande {REGLES['teletravail_anciennete']} mois d'ancienneté. Ancienneté : {mois} mois."
        )
        anomalies.append({"code": "NON_ELIGIBLE", "message": message})
    if not all(est_travaille(jour) for jour in jours):
        anomalies.append({"code": "DATES_INVALIDES", "message": "Pas de télétravail le week-end ou un jour férié."})
    if jours_occupes(demandes, ("conge", "teletravail", "formation")) & set(jours):
        anomalies.append({"code": "CHEVAUCHEMENT", "message": "Une autre demande existe déjà sur un de ces jours."})

    tous = jours_occupes(demandes, ("teletravail",)) | set(jours)
    for jour in jours:
        meme_semaine = [autre for autre in tous if autre.isocalendar()[:2] == jour.isocalendar()[:2]]
        if len(meme_semaine) > REGLES["teletravail_max_semaine"]:
            message = f"Le télétravail est limité à {REGLES['teletravail_max_semaine']} jours par semaine."
            anomalies.append({"code": "NON_ELIGIBLE", "message": message})
            break
    return anomalies


def controler_formation(employe: dict, demandes: list[dict], session: dict, jours: list[date]) -> list[dict]:
    """Renvoie toutes les règles non respectées par une inscription."""
    anomalies = []
    mois = mois_complets(employe["date_embauche"], date.today())
    if mois < REGLES["formation_anciennete"]:
        message = f"Une formation demande {REGLES['formation_anciennete']} mois d'ancienneté. Ancienneté : {mois} mois."
        anomalies.append({"code": "NON_ELIGIBLE", "message": message})

    inscriptions = [d for d in demandes if d["type"] == "formation" and d["statut"] in STATUTS_ACTIFS]
    if any(d["session_id"] == session["id"] for d in inscriptions):
        anomalies.append({"code": "NON_ELIGIBLE", "message": "Cette session est déjà demandée."})
    meme_annee = [d for d in inscriptions if d["dates"][0][:4] == session["date_debut"][:4]]
    if len(meme_annee) >= REGLES["formation_max_an"]:
        message = f"La limite est de {REGLES['formation_max_an']} formations par an."
        anomalies.append({"code": "NON_ELIGIBLE", "message": message})
    if session["places_restantes"] < 1:
        anomalies.append({"code": "SESSION_COMPLETE", "message": f"La session « {session['titre']} » est complète."})
    if jours_occupes(demandes, ("conge", "teletravail", "formation")) & set(jours):
        anomalies.append({"code": "CHEVAUCHEMENT", "message": "Une autre demande existe déjà sur ces jours."})
    return anomalies


def solde_disponible(employe: dict, demandes: list[dict]) -> float:
    """Retire du solde les congés annuels en attente."""
    en_attente = 0
    for demande in demandes:
        if demande["type"] == "conge" and demande["sous_type"] == "annuel" and demande["statut"] == "en_attente":
            en_attente += demande["nombre_jours"]
    return employe["solde"] - en_attente

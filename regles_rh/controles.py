"""Contrôles d'une demande. Ces fonctions n'utilisent pas la base : elles sont faciles à tester.

Chacune renvoie toutes les règles non respectées, pour que l'employé corrige tout en une fois.
"""

from dataclasses import dataclass, field
from datetime import date

from regles_rh.calendrier import est_travaille, mois_complets
from regles_rh.valeurs import REGLES

Anomalie = dict[str, str]


@dataclass
class Situation:
    """Ce qu'il faut savoir d'un employé pour contrôler sa demande."""

    type_contrat: str
    date_embauche: date
    solde: float
    aujourdhui: date
    # Congés annuels déjà demandés, pas encore retirés du solde.
    jours_en_attente: float = 0
    # Jours couverts par une demande en attente ou validée, avec le texte qui la décrit.
    jours_occupes: dict[date, str] = field(default_factory=dict)
    jours_teletravail: set[date] = field(default_factory=set)
    # Année de chaque formation en attente ou validée, par identifiant de session.
    formations: dict[int, int] = field(default_factory=dict)

    @property
    def anciennete(self) -> int:
        return mois_complets(self.date_embauche, self.aujourdhui)

    @property
    def solde_disponible(self) -> float:
        return self.solde - self.jours_en_attente


def anomalie(code: str, message: str) -> Anomalie:
    return {"code": code, "message": message}


def controler_debut(debut: date, situation: Situation) -> list[Anomalie]:
    """Refuse une date passée."""
    if debut < situation.aujourdhui:
        return [anomalie("DATES_INVALIDES", "La date de début est déjà passée.")]
    return []


def controler_chevauchement(situation: Situation, jours: list[date]) -> list[Anomalie]:
    """Refuse un jour déjà pris, et dit par quelle demande."""
    prises = list(dict.fromkeys(situation.jours_occupes[jour] for jour in jours if jour in situation.jours_occupes))
    if not prises:
        return []
    return [anomalie("CHEVAUCHEMENT", f"Ces dates touchent une demande qui existe déjà : {', '.join(prises)}.")]


def controler_conge(situation: Situation, sous_type: str, jours: list[date], motif: str) -> list[Anomalie]:
    """Contrôle un congé : préavis, chevauchement, puis règles propres à son type."""
    problemes = []
    nombre = len(jours)
    if sous_type not in REGLES["conges_sans_preavis"]:
        long = nombre >= REGLES["seuil_preavis_long"]
        preavis = REGLES["preavis_conge_long"] if long else REGLES["preavis_conge_court"]
        delai = (jours[0] - situation.aujourdhui).days
        if 0 <= delai < preavis:
            message = f"Il faut {preavis} jours de préavis. Le congé commence dans {delai} jours."
            problemes.append(anomalie("PREAVIS_NON_RESPECTE", message))
    problemes += controler_chevauchement(situation, jours)

    if sous_type == "annuel" and situation.solde_disponible < nombre:
        message = f"La demande compte {nombre} jours, mais il reste {situation.solde_disponible:g} jours disponibles."
        problemes.append(anomalie("SOLDE_INSUFFISANT", message))
    if sous_type == "exceptionnel" and nombre > REGLES["conge_exceptionnel_max"]:
        message = f"Un congé exceptionnel dure {REGLES['conge_exceptionnel_max']} jours au maximum."
        problemes.append(anomalie("NON_ELIGIBLE", message))
    if sous_type == "sans_solde":
        problemes += _controler_sans_solde(situation, nombre, motif)
    return problemes


def _controler_sans_solde(situation: Situation, nombre: int, motif: str) -> list[Anomalie]:
    problemes = []
    if situation.type_contrat not in REGLES["conge_sans_solde_contrats"]:
        message = f"Un employé en {situation.type_contrat} ne peut pas demander de congé sans solde."
        problemes.append(anomalie("NON_ELIGIBLE", message))
    if situation.anciennete < REGLES["conge_sans_solde_anciennete"]:
        message = f"Il faut {REGLES['conge_sans_solde_anciennete']} mois d'ancienneté."
        problemes.append(anomalie("NON_ELIGIBLE", message))
    if nombre > REGLES["conge_sans_solde_max"]:
        message = f"Un congé sans solde dure {REGLES['conge_sans_solde_max']} jours au maximum."
        problemes.append(anomalie("NON_ELIGIBLE", message))
    if not motif:
        problemes.append(anomalie("MOTIF_REQUIS", "Un congé sans solde demande un motif."))
    return problemes


def controler_teletravail(situation: Situation, jours: list[date], feries: set[str]) -> list[Anomalie]:
    """Contrôle le télétravail : ancienneté, jours travaillés, chevauchement et limite par semaine."""
    problemes = []
    minimum, maximum = REGLES["teletravail_anciennete"], REGLES["teletravail_max_semaine"]
    if situation.anciennete < minimum:
        message = f"Le télétravail demande {minimum} mois d'ancienneté. Ancienneté : {situation.anciennete} mois."
        problemes.append(anomalie("NON_ELIGIBLE", message))
    if not all(est_travaille(jour, feries) for jour in jours):
        problemes.append(anomalie("DATES_INVALIDES", "Pas de télétravail le week-end ou un jour férié."))
    problemes += controler_chevauchement(situation, jours)

    par_semaine: dict[tuple[int, int], int] = {}
    for jour in situation.jours_teletravail | set(jours):
        annee, semaine, _ = jour.isocalendar()
        par_semaine[annee, semaine] = par_semaine.get((annee, semaine), 0) + 1
    if any(par_semaine[jour.isocalendar()[:2]] > maximum for jour in jours):
        problemes.append(anomalie("NON_ELIGIBLE", f"Le télétravail est limité à {maximum} jours par semaine."))
    return problemes


def controler_formation(
    situation: Situation, session_id: int, titre: str, debut: date, jours: list[date], places_restantes: int
) -> list[Anomalie]:
    """Contrôle une inscription : ancienneté, limite par an, places et chevauchement."""
    problemes = []
    minimum, maximum = REGLES["formation_anciennete"], REGLES["formation_max_an"]
    if debut <= situation.aujourdhui:
        problemes.append(anomalie("DATES_INVALIDES", f"La session « {titre} » a déjà commencé."))
    if situation.anciennete < minimum:
        message = f"Une formation demande {minimum} mois d'ancienneté. Ancienneté : {situation.anciennete} mois."
        problemes.append(anomalie("NON_ELIGIBLE", message))
    if session_id in situation.formations:
        problemes.append(anomalie("NON_ELIGIBLE", "Cette session est déjà demandée."))
    if list(situation.formations.values()).count(debut.year) >= maximum:
        problemes.append(anomalie("NON_ELIGIBLE", f"La limite est de {maximum} formations par an."))
    if places_restantes < 1:
        problemes.append(anomalie("SESSION_COMPLETE", f"La session « {titre} » est complète."))
    return problemes + controler_chevauchement(situation, jours)


def controler_attestation(motif: str) -> list[Anomalie]:
    """Une attestation demande seulement un motif."""
    return [] if motif else [anomalie("MOTIF_REQUIS", "Une attestation demande un motif.")]

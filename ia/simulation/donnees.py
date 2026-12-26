"""Petites données fictives en mémoire, pour tester l'agent sans la base de Mohamed."""

from datetime import date, timedelta

AUJOURDHUI = date.today()


def il_y_a(annees: int) -> str:
    """Renvoie la date d'il y a plusieurs années."""
    return (AUJOURDHUI - timedelta(days=365 * annees + 2)).isoformat()


def dans_un_mois(decalage: int, jour: int) -> date:
    """Renvoie un jour d'un mois à venir : 1 pour le mois prochain."""
    mois = AUJOURDHUI.month - 1 + decalage
    return date(AUJOURDHUI.year + mois // 12, mois % 12 + 1, jour)


def creer_employe(nom: str, role: str, date_embauche: str, solde: float, contrat: str = "CDI") -> dict:
    """Prépare le dossier d'un employé, sans aucune demande."""
    return {
        "nom": nom,
        "role": role,
        "type_contrat": contrat,
        "date_embauche": date_embauche,
        "poste": "Consultant",
        "service": "Projets",
        "salaire": 12000,
        "solde": solde,
    }


EMPLOYES = {
    1: creer_employe("Karim", "employe", il_y_a(5), 12),
    2: creer_employe("Nadia", "employe", il_y_a(3), 10),
    3: creer_employe("Mehdi", "employe", (AUJOURDHUI - timedelta(days=62)).isoformat(), 3),
    4: creer_employe("Salma", "manager", il_y_a(7), 15),
    5: creer_employe("Hind", "rh", il_y_a(6), 15),
    6: creer_employe("Omar", "employe", il_y_a(2), 8, contrat="CDD"),
}


def creer_session(numero: int, titre: str, debut: date, duree: int, modalite: str, places: int) -> dict:
    """Prépare une session de formation, qui commence un lundi."""
    debut += timedelta(days=(7 - debut.weekday()) % 7)
    return {
        "id": numero,
        "titre": titre,
        "date_debut": debut.isoformat(),
        "date_fin": (debut + timedelta(days=duree - 1)).isoformat(),
        "duree_jours": duree,
        "modalite": modalite,
        "places_restantes": places,
    }


SESSIONS = [
    creer_session(1, "Python pour débuter", dans_un_mois(2, 5), 2, "distance", 6),
    creer_session(2, "Python avancé", dans_un_mois(2, 12), 4, "distance", 5),
    creer_session(3, "Analyse de données avec Power BI", dans_un_mois(1, 4), 3, "distance", 4),
    creer_session(4, "Analyse de données avec Excel", dans_un_mois(1, 15), 2, "distance", 8),
    creer_session(5, "Gestion de projet agile", AUJOURDHUI + timedelta(days=1), 2, "presentiel", 3),
    creer_session(6, "Communication en équipe", dans_un_mois(1, 10), 1, "presentiel", 0),
]

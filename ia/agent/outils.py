"""Outils de l'agent : recherche documentaire et outils découverts sur le serveur MCP."""

from langchain_core.tools import BaseTool, tool

from agent.schemas import DemandeRH
from rag.recherche import garder_les_plus_proches, rechercher

OUTIL_CREATION = "creer_demande_rh"
# Le code appelle cet outil avant chaque demande. Le modèle n'en a pas besoin.
OUTIL_CONTROLE = "verifier_demande_rh"
OUTILS_DOCUMENTS = ("rechercher_documents", "comparer_dispositifs")

# Règles à citer avec chaque demande. Chaque recherche donne une section.
REGLES_A_CITER = {
    "annuel": ["préavis à respecter pour poser un congé"],
    "exceptionnel": ["congé exceptionnel : événements et durée"],
    "sans_solde": ["congé sans solde : conditions et durée"],
    "teletravail": ["télétravail : ancienneté minimale", "télétravail : nombre de jours par semaine"],
    "formation": ["formation : ancienneté minimale", "formation : nombre de formations par an"],
    "attestation": ["faire une demande d'attestation"],
}

# Règles à citer quand une demande est refusée pour une raison précise.
REGLES_PAR_PROBLEME = {
    "PREAVIS_NON_RESPECTE": "préavis à respecter pour poser un congé",
    "SOLDE_INSUFFISANT": "solde nécessaire pour un congé annuel",
    "CHEVAUCHEMENT": "congé : absence de chevauchement avec une autre demande",
    "SESSION_COMPLETE": "formation : places disponibles dans une session",
}

# Le modèle conseillait d'attendre une place, alors que la règle ne prévoit pas de liste d'attente.
SOLUTIONS = {
    "PREAVIS_NON_RESPECTE": "choisir une date plus tardive",
    "SOLDE_INSUFFISANT": "réduire le nombre de jours",
    "CHEVAUCHEMENT": "choisir d'autres dates, ou annuler d'abord l'autre demande dans la page « Mon année »",
    "SESSION_COMPLETE": "choisir une autre session, car il n'y a pas de liste d'attente",
}


@tool
def rechercher_documents(question: str) -> str:
    """Répond à une question sur une règle, un droit ou une procédure, avec les documents RH.

    Inutile avant creer_demande_rh, qui contrôle déjà toutes les règles.

    question : une phrase courte avec les mots d'un document RH, par exemple « préavis pour un congé annuel »
    ou « accepter un cadeau d'un fournisseur ».
    """
    raise NotImplementedError("Le graphe exécute cette recherche, car elle dépend du rôle de l'employé.")


@tool
def comparer_dispositifs(premier: str, deuxieme: str) -> str:
    """Compare deux dispositifs RH, par exemple « congé exceptionnel » et « congé sans solde »."""
    raise NotImplementedError("Le graphe exécute cette recherche, car elle dépend du rôle de l'employé.")


# Dernière liste reçue du serveur. Elle garde la même consigne si le serveur s'arrête.
_derniers_outils: list[BaseTool] = []


def lister_outils_du_modele(outils_mcp: dict[str, BaseTool]) -> list[BaseTool]:
    """Réunit la recherche documentaire et les outils MCP, toujours dans le même ordre."""
    if outils_mcp:
        noms = sorted(nom for nom in outils_mcp if nom != OUTIL_CONTROLE)
        _derniers_outils[:] = [outils_mcp[nom] for nom in noms]
    return [rechercher_documents, comparer_dispositifs, *_derniers_outils]


def chercher_passages(questions: list[str], role: str) -> list:
    """Cherche les passages utiles pour une ou deux questions, sans répétition."""
    passages, vus = [], set()
    for question in questions:
        for fragment, score in garder_les_plus_proches(rechercher(question, role)):
            cle = (fragment.metadata["document"], fragment.metadata["section"])
            if cle not in vus:
                vus.add(cle)
                passages.append((fragment, score))
    return passages


def chercher_regles(demande: DemandeRH, role: str, codes: list[str], raisons: str = "") -> list:
    """Trouve les sections à citer : celles du problème trouvé, ou celles du type de demande.

    raisons : les messages du contrôle. « 3 mois d'ancienneté » n'a pas besoin de la règle sur les jours par semaine.
    """
    regles = [REGLES_PAR_PROBLEME[code] for code in codes if code in REGLES_PAR_PROBLEME]
    # Les autres problèmes, comme l'ancienneté, sont expliqués dans les règles du type de demande.
    if len(regles) < len(codes) or not codes:
        du_type = REGLES_A_CITER.get(demande.sous_type or "") or REGLES_A_CITER[demande.type]
        mots = [mot for mot in ("ancienneté", "par semaine", "par an") if mot in raisons]
        regles += [regle for regle in du_type if any(mot in regle for mot in mots)] or du_type
    passages = []
    for regle in regles:
        passages += rechercher(regle, role, nombre=1)
    return passages

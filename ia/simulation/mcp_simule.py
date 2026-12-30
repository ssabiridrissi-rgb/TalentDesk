"""Vrai serveur MCP avec de petites données en mémoire. Il est remplacé par celui de Mohamed après la fusion.

Commande : uv run --directory ia python -m simulation.mcp_simule
"""

from collections.abc import Callable
from datetime import date
from typing import Literal

import jwt
from fastmcp import FastMCP
from fastmcp.server.dependencies import get_http_headers

from configuration import SECRET_JWT
from simulation.donnees import EMPLOYES, SESSIONS
from simulation.regles import (
    ErreurRH,
    controler_conge,
    controler_formation,
    controler_teletravail,
    lire_date,
    lister_jours,
    solde_disponible,
)

mcp = FastMCP("TalentDesk RH (simulation)")

TypeConge = Literal["annuel", "exceptionnel", "sans_solde"]
TypeDemande = Literal["conge", "teletravail", "formation", "attestation"]

DEMANDES: list[dict] = []
# Une confirmation déjà utilisée renvoie la même demande : elle n'en crée jamais une deuxième.
CONFIRMATIONS: dict[str, dict] = {}


def lire_identite() -> int:
    """Lit l'employé dans le jeton signé. Le modèle ne peut pas le choisir."""
    entetes = get_http_headers(include={"authorization"})
    jeton = entetes.get("authorization", "").removeprefix("Bearer ")
    try:
        return int(jwt.decode(jeton, SECRET_JWT, algorithms=["HS256"])["employe_id"])
    except (jwt.InvalidTokenError, KeyError, ValueError) as erreur:
        raise ErreurRH("NON_AUTORISE", "Session absente ou expirée. Reconnectez-vous.") from erreur


def repondre(action: Callable[[int], dict]) -> dict:
    """Exécute une action pour l'employé connecté, et met la réponse au format du contrat."""
    try:
        return {"ok": True, "donnees": action(lire_identite())}
    except ErreurRH as erreur:
        return {"ok": False, "erreur": {"code": erreur.code, "message": erreur.message}}


def demandes_de(employe_id: int) -> list[dict]:
    """Renvoie les demandes d'un seul employé."""
    return [demande for demande in DEMANDES if demande["employe_id"] == employe_id]


def dans_la_periode(debut: str, fin: str, date_debut: str | None, date_fin: str | None) -> bool:
    """Vérifie si un élément touche la période demandée."""
    return (not date_debut or fin >= date_debut) and (not date_fin or debut <= date_fin)


@mcp.tool
def consulter_dossier_employe(
    rubrique: Literal["contrat", "soldes", "demandes", "formations"],
    date_debut: str | None = None,
    date_fin: str | None = None,
) -> dict:
    """Lit le dossier de l'employé connecté : contrat, soldes de congés, demandes ou formations déjà faites.

    Dates facultatives au format AAAA-MM-JJ, pour filtrer les demandes et les formations.
    """

    def lire(employe_id: int) -> dict:
        employe = EMPLOYES[employe_id]
        if rubrique == "contrat":
            champs = ("type_contrat", "date_embauche", "poste", "service", "salaire")
            return {"rubrique": rubrique, "elements": [{champ: employe[champ] for champ in champs}]}
        if rubrique == "soldes":
            return {"rubrique": rubrique, "elements": [{"type_conge": "annuel", "solde": employe["solde"]}]}

        elements = []
        for demande in demandes_de(employe_id):
            dates = demande["dates"]
            if dates and not dans_la_periode(dates[0], dates[-1], date_debut, date_fin):
                continue
            if rubrique == "demandes":
                champs = ("numero", "type", "sous_type", "dates", "nombre_jours", "statut")
                elements.append({champ: demande[champ] for champ in champs})
            elif demande["type"] == "formation":
                session = trouver_session(demande["session_id"])
                champs = ("titre", "date_debut", "date_fin")
                elements.append({champ: session[champ] for champ in champs} | {"statut": demande["statut"]})
        return {"rubrique": rubrique, "elements": elements}

    return repondre(lire)


def session_convient(session: dict, mots: list[str], modalite: str | None, duree_max_jours: int | None) -> bool:
    """Dit si une session répond aux critères. Un critère absent accepte tout."""
    return (
        all(mot in session["titre"].lower() for mot in mots)
        and (not modalite or session["modalite"] == modalite)
        and (not duree_max_jours or session["duree_jours"] <= duree_max_jours)
    )


@mcp.tool
def rechercher_formations(
    competence: str | None = None,
    modalite: Literal["distance", "presentiel"] | None = None,
    date_debut: str | None = None,
    date_fin: str | None = None,
    duree_max_jours: int | None = None,
) -> dict:
    """Cherche les sessions de formation du catalogue. Tous les critères sont facultatifs.

    competence : un ou deux mots, par exemple « Python ». Dates au format AAAA-MM-JJ.
    « Moins de trois jours » donne duree_max_jours = 2.
    """

    def chercher(_employe_id: int) -> dict:
        mots = (competence or "").lower().split()
        sessions = [session for session in SESSIONS if session_convient(session, mots, modalite, duree_max_jours)]
        return {
            "sessions": [
                session
                for session in sessions
                if dans_la_periode(session["date_debut"], session["date_fin"], date_debut, date_fin)
            ]
        }

    return repondre(chercher)


@mcp.tool
def calculer_conges(date_debut: str, date_fin: str, type_conge: TypeConge) -> dict:
    """Calcule les jours décomptés d'une absence et le solde restant. À utiliser pour tout calcul de congé.

    Dates au format AAAA-MM-JJ, premier et dernier jour d'absence compris.
    """

    def calculer(employe_id: int) -> dict:
        employe = EMPLOYES[employe_id]
        nombre = len(lister_jours(lire_date(date_debut), lire_date(date_fin)))
        retires = nombre if type_conge == "annuel" else 0
        disponible = solde_disponible(employe, demandes_de(employe_id))
        return {"jours_decomptes": nombre, "solde_actuel": employe["solde"], "solde_restant": disponible - retires}

    return repondre(calculer)


def trouver_session(session_id: int | None) -> dict:
    """Trouve une session de formation par son identifiant."""
    for session in SESSIONS:
        if session["id"] == session_id:
            return session
    raise ErreurRH("INTROUVABLE", "Cette session de formation n'existe pas.")


def choisir_validateur(employe: dict, type_demande: str) -> str:
    """Le RH traite les attestations et les demandes des managers."""
    if type_demande == "attestation" or employe["role"] != "employe":
        return "Service RH"
    return "Salma (manager)"


def etudier_conge(
    employe: dict, demandes: list[dict], sous_type: str | None, dates: list[str], motif: str
) -> tuple[list[date], list[dict]]:
    """Renvoie les jours décomptés et les anomalies d'un congé."""
    if sous_type not in ("annuel", "exceptionnel", "sans_solde") or not dates:
        raise ErreurRH("DATES_INVALIDES", "Un congé demande un type, une date de début et une date de fin.")
    jours = lister_jours(lire_date(dates[0]), lire_date(dates[-1]))
    if not jours:
        raise ErreurRH("DATES_INVALIDES", "Cette période ne contient aucun jour travaillé.")
    return jours, controler_conge(employe, demandes, sous_type, jours, motif)


def etudier_teletravail(employe: dict, demandes: list[dict], dates: list[str]) -> tuple[list[date], list[dict]]:
    """Renvoie les jours demandés et les anomalies d'un télétravail."""
    jours = sorted({lire_date(jour) for jour in dates})
    if not jours:
        raise ErreurRH("DATES_INVALIDES", "Le télétravail demande au moins un jour.")
    return jours, controler_teletravail(employe, demandes, jours)


def etudier_attestation(sous_type: str | None, motif: str) -> list[dict]:
    """Renvoie les anomalies d'une demande d'attestation."""
    if sous_type not in ("travail", "salaire"):
        raise ErreurRH("INTROUVABLE", "Le type d'attestation est « travail » ou « salaire ».")
    return [] if motif else [{"code": "MOTIF_REQUIS", "message": "Une attestation demande un motif."}]


def etudier(
    employe_id: int, type_demande: str, sous_type: str | None, dates: list[str], motif: str, session_id: int | None
) -> dict:
    """Calcule le récapitulatif d'une demande et relève tout ce qui n'est pas conforme."""
    employe, demandes = EMPLOYES[employe_id], demandes_de(employe_id)
    solde = solde_disponible(employe, demandes)
    jours: list[date] = []

    if type_demande == "conge":
        jours, anomalies = etudier_conge(employe, demandes, sous_type, dates, motif)
        solde -= len(jours) if sous_type == "annuel" else 0
    elif type_demande == "teletravail":
        jours, anomalies = etudier_teletravail(employe, demandes, dates)
    elif type_demande == "formation":
        session = trouver_session(session_id)
        dates = [session["date_debut"], session["date_fin"]]
        jours = lister_jours(lire_date(dates[0]), lire_date(dates[1]))
        anomalies = controler_formation(employe, demandes, session, jours)
    else:
        anomalies = etudier_attestation(sous_type, motif)

    if jours and jours[0] < date.today():
        anomalies.insert(0, {"code": "DATES_INVALIDES", "message": "La date de début est déjà passée."})
    return {
        "dates": dates,
        "jours": [jour.isoformat() for jour in jours],
        "nombre_jours": len(jours),
        "solde_restant": solde,
        "validateur": choisir_validateur(employe, type_demande),
        "anomalies": anomalies,
    }


@mcp.tool
def verifier_demande_rh(
    type: TypeDemande,
    dates: list[str],
    sous_type: str | None = None,
    motif: str | None = None,
    session_id: int | None = None,
) -> dict:
    """Contrôle une demande sans la créer : nombre de jours, solde restant, validateur et anomalies."""

    def verifier(employe_id: int) -> dict:
        etude = etudier(employe_id, type, sous_type, dates, motif or "", session_id)
        return {champ: etude[champ] for champ in ("nombre_jours", "solde_restant", "validateur", "anomalies")}

    return repondre(verifier)


@mcp.tool
def creer_demande_rh(
    type: TypeDemande,
    dates: list[str],
    sous_type: str | None = None,
    motif: str | None = None,
    session_id: int | None = None,
) -> dict:
    """Prépare une demande RH pour l'employé connecté. Aucun autre outil n'est utile avant, sauf pour une formation.

    La demande est créée seulement après sa confirmation.

    dates, au format AAAA-MM-JJ : pour un congé, la date de début puis la date de fin ; pour le télétravail,
    chaque jour demandé ; pour une formation ou une attestation, une liste vide.
    sous_type : pour un congé « annuel », « exceptionnel » ou « sans_solde » ; pour une attestation « travail »
    ou « salaire ». motif : obligatoire pour une attestation ou un congé sans solde.
    session_id : l'identifiant trouvé avec rechercher_formations, seulement pour une formation.
    """

    def creer(employe_id: int) -> dict:
        confirmation = get_http_headers().get("x-confirmation-id")
        if not confirmation:
            raise ErreurRH("CONFIRMATION_REQUISE", "L'employé doit d'abord confirmer la demande.")
        if confirmation in CONFIRMATIONS:
            demande = CONFIRMATIONS[confirmation]
            if demande["employe_id"] != employe_id:
                raise ErreurRH("NON_AUTORISE", "Cette confirmation appartient à un autre employé.")
        else:
            etude = etudier(employe_id, type, sous_type, dates, motif or "", session_id)
            if etude["anomalies"]:
                raise ErreurRH(**etude["anomalies"][0])
            demande = {
                "numero": f"DEM-{len(DEMANDES) + 1:04d}",
                "employe_id": employe_id,
                "type": type,
                "sous_type": sous_type,
                "motif": motif,
                "session_id": session_id,
                "statut": "en_attente",
                **etude,
            }
            DEMANDES.append(demande)
            CONFIRMATIONS[confirmation] = demande
            if type == "formation":
                trouver_session(session_id)["places_restantes"] -= 1
        return {champ: demande[champ] for champ in ("numero", "statut", "validateur")}

    return repondre(creer)


if __name__ == "__main__":
    mcp.run(transport="http", host="127.0.0.1", port=8002)

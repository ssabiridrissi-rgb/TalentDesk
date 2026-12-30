"""Serveur MCP de TalentDesk : cinq outils RH, reliés à la base.

Commande, depuis la racine du projet : uv run python -m mcp_server.serveur

Les textes des outils sont lus par le modèle de langage pour choisir le bon. Ils ont servi aux 24 cas de test :
les changer peut changer le comportement de l'assistant.
"""

import logging
import time
from collections.abc import Callable
from datetime import datetime
from functools import lru_cache
from typing import Literal

from fastmcp import FastMCP
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from base.connexion import Base, lire_chemin
from base.modeles import AppelMCP, Employe
from mcp_server.identite import lire_confirmation, lire_employe_id, lire_secret, ouvrir_dossier
from regles_rh import consultation
from regles_rh.calendrier import lire_date, lister_jours
from regles_rh.demandes import (
    Saisie,
    creer,
    etudier,
    lire_feries,
    lire_situation,
    nommer_validateur,
    retire_du_solde,
)
from regles_rh.erreurs import ErreurRH

JOURNAL = logging.getLogger(__name__)
ADRESSE, PORT = "127.0.0.1", 8002

mcp = FastMCP("TalentDesk RH")

TypeConge = Literal["annuel", "exceptionnel", "sans_solde"]
TypeDemande = Literal["conge", "teletravail", "formation", "attestation"]
Action = Callable[[Session, Employe], dict]


@lru_cache
def ouvrir_base() -> Base:
    """Ouvre la base une seule fois."""
    return Base(lire_chemin())


def repondre(outil: str, action: Action, detail: str | None = None, ecriture: bool = False) -> dict:
    """Exécute une action pour l'employé connecté, au format du contrat, et note l'appel."""
    debut = time.perf_counter()
    employe_id = None
    try:
        identifiant = lire_employe_id()
        base = ouvrir_base()
        with base.ecrire() if ecriture else base.lire() as session:
            employe = ouvrir_dossier(session, identifiant)
            employe_id = identifiant
            reponse = {"ok": True, "donnees": action(session, employe)}
    except ErreurRH as erreur:
        reponse = {"ok": False, "erreur": {"code": erreur.code, "message": erreur.message}}
    except SQLAlchemyError:
        JOURNAL.exception("Base inaccessible pendant %s", outil)
        message = "Le dossier RH est inaccessible pour le moment. Réessayez dans quelques minutes."
        reponse = {"ok": False, "erreur": {"code": "ERREUR_INTERNE", "message": message}}
    if employe_id is not None:
        noter_appel(employe_id, outil, detail, reponse, debut)
    return reponse


def noter_appel(employe_id: int, outil: str, detail: str | None, reponse: dict, debut: float) -> None:
    """Enregistre l'appel pour le suivi en direct, sans aucune donnée du dossier."""
    try:
        with ouvrir_base().ecrire() as session:
            session.add(
                AppelMCP(
                    employe_id=employe_id,
                    outil=outil,
                    detail=detail,
                    succes=reponse["ok"],
                    code_erreur=None if reponse["ok"] else reponse["erreur"]["code"],
                    duree_ms=round((time.perf_counter() - debut) * 1000),
                    appele_le=datetime.now(),
                )
            )
    except SQLAlchemyError:
        # Le suivi est un confort : son échec ne doit jamais faire échouer une demande déjà créée.
        JOURNAL.exception("Appel de %s non enregistré", outil)


@mcp.tool
def consulter_dossier_employe(
    rubrique: Literal["contrat", "soldes", "demandes", "formations"],
    date_debut: str | None = None,
    date_fin: str | None = None,
) -> dict:
    """Lit le dossier de l'employé connecté : contrat, soldes de congés, demandes ou formations déjà faites.

    Dates facultatives au format AAAA-MM-JJ, pour filtrer les demandes et les formations.
    """

    def lire(_session: Session, employe: Employe) -> dict:
        if rubrique == "contrat":
            elements = [consultation.decrire_contrat(employe)]
        elif rubrique == "soldes":
            elements = consultation.decrire_soldes(employe)
        elif rubrique == "demandes":
            demandes = consultation.lire_demandes(employe, date_debut, date_fin)
            elements = [consultation.decrire_demande(demande) for demande in demandes]
        else:
            elements = consultation.lire_formations(employe, date_debut, date_fin)
        return {"rubrique": rubrique, "elements": elements}

    return repondre("consulter_dossier_employe", lire, detail=rubrique)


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

    def chercher(session: Session, _employe: Employe) -> dict:
        trouvees = consultation.rechercher_formations(
            session, competence, modalite, date_debut, date_fin, duree_max_jours
        )
        return {"sessions": [consultation.decrire_session(formation) for formation in trouvees]}

    return repondre("rechercher_formations", chercher)


@mcp.tool
def calculer_conges(date_debut: str, date_fin: str, type_conge: TypeConge) -> dict:
    """Calcule les jours décomptés d'une absence et le solde restant. À utiliser pour tout calcul de congé.

    Dates au format AAAA-MM-JJ, premier et dernier jour d'absence compris.
    """

    def calculer(session: Session, employe: Employe) -> dict:
        jours = lister_jours(lire_date(date_debut), lire_date(date_fin), lire_feries(session))
        situation = lire_situation(session, employe, datetime.now().date())
        retires = len(jours) if retire_du_solde(session, "conge", type_conge) else 0
        return {
            "jours_decomptes": len(jours),
            "solde_actuel": consultation.simplifier(situation.solde),
            "solde_restant": consultation.simplifier(situation.solde_disponible - retires),
        }

    return repondre("calculer_conges", calculer)


@mcp.tool
def verifier_demande_rh(
    type: TypeDemande,
    dates: list[str],
    sous_type: str | None = None,
    motif: str | None = None,
    session_id: int | None = None,
) -> dict:
    """Contrôle une demande sans la créer : nombre de jours, solde restant, validateur et anomalies."""

    def verifier(session: Session, employe: Employe) -> dict:
        etude = etudier(session, employe, Saisie(type, dates, sous_type, motif, session_id))
        return {
            "nombre_jours": len(etude.jours),
            "solde_restant": consultation.simplifier(etude.solde_restant),
            "validateur": etude.validateur,
            "anomalies": etude.anomalies,
        }

    return repondre("verifier_demande_rh", verifier, detail=type)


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

    def ajouter(session: Session, employe: Employe) -> dict:
        confirmation = lire_confirmation()
        if not confirmation:
            raise ErreurRH("CONFIRMATION_REQUISE", "L'employé doit d'abord confirmer la demande.")
        saisie = Saisie(type, dates, sous_type, motif, session_id)
        demande = creer(session, employe, saisie, "assistant", confirmation)
        validateur = nommer_validateur(employe, demande.type)
        return {"numero": demande.numero, "statut": demande.statut, "validateur": validateur}

    return repondre("creer_demande_rh", ajouter, detail=type, ecriture=True)


def main() -> None:
    lire_secret()
    if not lire_chemin().exists():
        raise SystemExit("La base n'existe pas. Lancez d'abord : uv run python -m base.creer_base")
    # Chaque appel porte son jeton et se suffit à lui-même : aucune session à garder en mémoire.
    mcp.run(transport="http", host=ADRESSE, port=PORT, stateless_http=True)


if __name__ == "__main__":
    main()

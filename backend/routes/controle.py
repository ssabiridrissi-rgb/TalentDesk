"""Contrôle de l'IA par le RH : journal, chiffres, documents et état des services."""

from collections import Counter
from datetime import date, datetime
from statistics import median
from typing import Annotated

from fastapi import APIRouter, Form, Query, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend import client_ia, schemas
from backend.dependances import BaseRH, GestionnaireRH
from backend.vues import decrire_employe
from base.modeles import Document, Employe, JournalAgent, Message
from regles_rh.erreurs import ErreurRH

routes = APIRouter(tags=["Contrôle de l'IA"])

LIGNES_PAR_PAGE = 20


# --- Journal ---


@routes.get("/journal")
def lire_journal(
    _identite: GestionnaireRH,
    base: BaseRH,
    outil: str | None = None,
    succes: bool | None = None,
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
) -> schemas.Journal:
    """Outils utilisés par l'agent, du plus récent au plus ancien."""
    filtres = []
    if outil:
        filtres.append(JournalAgent.outil == outil)
    if succes is not None:
        filtres.append(JournalAgent.succes == succes)
    champs = ("id", "outil", "parametres", "resultat", "succes", "cree_le")
    with base.lire() as session:
        total = session.scalar(select(func.count()).select_from(JournalAgent).where(*filtres))
        requete = select(JournalAgent).where(*filtres).order_by(JournalAgent.id.desc())
        lignes = session.scalars(requete.limit(LIGNES_PAR_PAGE).offset((page - 1) * LIGNES_PAR_PAGE))
        entrees = [
            {champ: getattr(ligne, champ) for champ in champs} | {"employe": decrire_employe(ligne.employe)}
            for ligne in lignes
        ]
        return schemas.Journal(entrees=entrees, total=total)


def lire_codes(resultat: dict) -> list[str]:
    """Codes d'un appel sans succès : son erreur, ou les anomalies d'une demande contrôlée."""
    if erreur := resultat.get("erreur"):
        return [erreur["code"]]
    return [anomalie["code"] for anomalie in (resultat.get("donnees") or {}).get("anomalies", [])]


@routes.get("/journal/statistiques")
def lire_statistiques(_identite: GestionnaireRH, base: BaseRH) -> schemas.Statistiques:
    """Temps de réponse de l'assistant, outils utilisés et raisons des échecs."""
    with base.lire() as session:
        durees = session.scalars(select(Message.duree_ms).where(Message.duree_ms.is_not(None))).all()
        lignes = session.execute(select(JournalAgent.outil, JournalAgent.succes, JournalAgent.resultat)).all()
    appels = Counter(outil for outil, _, _ in lignes)
    echecs = Counter(outil for outil, succes, _ in lignes if not succes)
    codes = Counter(code for _, succes, resultat in lignes if not succes for code in lire_codes(resultat))
    return schemas.Statistiques(
        reponses=len(durees),
        duree_mediane_ms=round(median(durees)) if durees else None,
        appels=len(lignes),
        taux_succes=1 - echecs.total() / len(lignes) if lignes else None,
        par_outil=[{"outil": o, "appels": n, "echecs": echecs[o]} for o, n in appels.most_common()],
        par_erreur=[{"code": code, "nombre": nombre} for code, nombre in codes.most_common()],
    )


# --- Documents ---


def noter_document(session: Session, fiche: dict, importe_par: int | None = None) -> dict:
    """Garde les métadonnées d'un document dans la base. Le service IA reste la référence."""
    requete = select(Document).where(Document.code == fiche["code"], Document.version == fiche["version"])
    document = session.scalar(requete)
    if document is None:
        document = Document(code=fiche["code"], version=fiche["version"])
        session.add(document)
    document.date_effet = date.fromisoformat(fiche["date_effet"])
    for champ in ("titre", "type_document", "categorie_personnel", "en_vigueur"):
        setattr(document, champ, fiche[champ])
    if importe_par is not None:
        document.importe_par, document.importe_le = importe_par, datetime.now()
    session.flush()
    auteur = session.get(Employe, document.importe_par) if document.importe_par else None
    return fiche | {"importe_par": auteur.nom_complet if auteur else None, "importe_le": document.importe_le}


@routes.get("/documents")
def lister_documents(identite: GestionnaireRH, base: BaseRH) -> schemas.SortieDocuments:
    """Documents lus par l'assistant, avec la version en vigueur."""
    fiches = client_ia.appeler("GET", "/ia/documents", identite.jeton)["documents"]
    with base.ecrire() as session:
        return schemas.SortieDocuments(documents=[noter_document(session, fiche) for fiche in fiches])


@routes.post("/documents")
def importer_document(
    identite: GestionnaireRH,
    base: BaseRH,
    fichier: UploadFile,
    titre: Annotated[str, Form()],
    type_document: Annotated[str, Form()],
    categorie_personnel: Annotated[str, Form()],
    version: Annotated[int, Form()],
    date_effet: Annotated[str, Form()],
    code: Annotated[str | None, Form()] = None,
    remplacer: Annotated[bool, Form()] = False,
) -> schemas.SortieImport:
    """Transmet un document au service IA, qui le contrôle et met l'index à jour."""
    champs = {
        "titre": titre,
        "type_document": type_document,
        "categorie_personnel": categorie_personnel,
        "version": str(version),
        "date_effet": date_effet,
        "remplacer": str(remplacer).lower(),
    }
    if code:
        champs["code"] = code
    fichiers = {"fichier": (fichier.filename or "document", fichier.file)}
    reponse = client_ia.appeler("POST", "/ia/documents", identite.jeton, data=champs, files=fichiers)
    with base.ecrire() as session:
        fiche = noter_document(session, reponse["document"], importe_par=identite.employe_id)
        return schemas.SortieImport(document=fiche, documents=reponse["documents"], fragments=reponse["fragments"])


@routes.post("/documents/reindexer")
def reindexer(identite: GestionnaireRH) -> schemas.Indexation:
    """Recrée l'index complet."""
    return schemas.Indexation(**client_ia.appeler("POST", "/ia/documents/reindexer", identite.jeton))


@routes.get("/sante")
def lire_sante(_identite: GestionnaireRH) -> schemas.Sante:
    """État de chaque service. Une panne de l'IA est une information ici, pas une erreur."""
    try:
        etat = client_ia.appeler("GET", "/ia/sante", delai=15)
    except ErreurRH:
        return schemas.Sante(service_ia={"disponible": False}, modele=None, index=None, mcp=None)
    return schemas.Sante(service_ia={"disponible": True}, modele=etat["modele"], index=etat["index"], mcp=etat["mcp"])

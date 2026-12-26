"""Faux service IA : mêmes routes et mêmes formats que celui de Saad, avec des réponses fixes.

Il sert aux tests du backend, et à travailler sur l'interface sans Ollama. Il ne crée aucune demande.
Commande : uv run python -m tests.api.faux_ia
"""

import os
import time
import uuid
from datetime import date

import jwt
import uvicorn
from fastapi import FastAPI, Form, Header, UploadFile
from fastapi.responses import JSONResponse

app = FastAPI(title="Faux service IA")

SOURCE = {
    "document": "Politique de congés",
    "section": "5. Préavis à respecter",
    "version": 2,
    "date_effet": "2026-09-01",
    "extrait": "Règle : une absence de 5 jours ou plus se demande 15 jours avant.",
}
DEMANDE = {"type": "conge", "sous_type": "annuel", "dates": ["2027-04-05", "2027-04-09"]}
LECTURE = {
    "nom": "consulter_dossier_employe",
    "parametres": {"rubrique": "soldes"},
    "resultat": {"ok": True, "donnees": {"rubrique": "soldes", "elements": [{"type_conge": "annuel", "solde": 12}]}},
    "succes": True,
}
CONTROLE = {
    "nom": "verifier_demande_rh",
    "parametres": DEMANDE,
    "resultat": {
        "ok": True,
        "donnees": {"nombre_jours": 5, "solde_restant": 7, "validateur": "Salma Bennani (manager)", "anomalies": []},
    },
    "succes": True,
}
CREATION = {
    "nom": "creer_demande_rh",
    "parametres": DEMANDE,
    "resultat": {
        "ok": True,
        "donnees": {"numero": "DEM-0021", "statut": "en_attente", "validateur": "Salma Bennani (manager)"},
    },
    "succes": True,
}
CORPUS = {
    "code": "POL-CONGES",
    "titre": "Politique de congés",
    "type_document": "politique",
    "categorie_personnel": "tous",
    "version": 2,
    "date_effet": "2026-09-01",
    "en_vigueur": True,
}

# Demande en attente et outils déjà appelés, par conversation. Comme le vrai agent, on les renvoie après le « oui ».
EN_ATTENTE: dict[str, dict] = {}
DOCUMENTS: list[dict] = [dict(CORPUS)]
# Pour simuler une panne : (statut, code, message).
PANNE: list[tuple[int, str, str]] = []


def remettre_a_zero() -> None:
    EN_ATTENTE.clear()
    PANNE.clear()
    DOCUMENTS[:] = [dict(CORPUS)]


def erreur(statut: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"erreur": {"code": code, "message": message}}, statut)


def role(authorization: str) -> str | None:
    """Vérifie le jeton comme le vrai service."""
    try:
        contenu = jwt.decode(
            authorization.removeprefix("Bearer "),
            os.environ["SECRET_JWT"],
            algorithms=["HS256"],
            options={"require": ["exp"]},
        )
        int(contenu["employe_id"])
        return contenu["role"]
    except (jwt.InvalidTokenError, KeyError):
        return None


def repondre(texte: str, sources=(), outils=(), confirmation=None) -> dict:
    return {"reponse": texte, "sources": list(sources), "outils": list(outils), "confirmation": confirmation}


@app.post("/ia/messages")
def message(entree: dict, authorization: str = Header("")):
    if role(authorization) is None:
        return erreur(403, "NON_AUTORISE", "Session absente ou expirée. Reconnectez-vous.")
    if PANNE:
        return erreur(*PANNE[0])
    conversation, texte = entree["conversation_id"], entree["message"].lower().strip(" .!")
    en_attente = EN_ATTENTE.get(conversation)
    if en_attente and texte in ("oui", "non"):
        return conclure(conversation, texte == "oui")
    if "lent" in texte:
        time.sleep(0.05)
    if "congé du" not in texte:
        EN_ATTENTE.pop(conversation, None)
        return repondre("Il faut 15 jours de préavis (Politique de congés, section 5).", [SOURCE], [LECTURE])
    confirmation = {
        "id": str(uuid.uuid4()),
        "type": "conge",
        "dates": DEMANDE["dates"],
        "nombre_jours": 5.0,
        "solde_restant": 7.0,
        "motif": None,
        "validateur": "Salma Bennani (manager)",
    }
    EN_ATTENTE[conversation] = confirmation
    return repondre(
        "Voici la demande : congé annuel du 5 au 9 avril 2027.\nConfirmez-vous cette demande ?",
        [SOURCE],
        [LECTURE, CONTROLE],
        confirmation,
    )


def conclure(conversation: str, accepte: bool) -> dict:
    demande = EN_ATTENTE.pop(conversation)
    if "suite" in demande:
        # Deux demandes dans la même phrase : elles se confirment l'une après l'autre.
        EN_ATTENTE[conversation] = suite = demande["suite"]
        outils = [LECTURE, CONTROLE, CREATION] if accepte else [LECTURE, CONTROLE]
        return repondre("Et la deuxième demande ?", [SOURCE], outils, suite)
    if demande.get("deuxieme"):
        return repondre("Deux demandes créées.", [SOURCE], [LECTURE, CONTROLE, CREATION, CREATION])
    if accepte:
        return repondre("Demande DEM-0021 créée.", [SOURCE], [LECTURE, CONTROLE, CREATION])
    return repondre("Demande annulée, rien n'a été créé.", [SOURCE], [LECTURE, CONTROLE])


@app.post("/ia/confirmations")
def confirmation(entree: dict, authorization: str = Header("")):
    if role(authorization) is None:
        return erreur(403, "NON_AUTORISE", "Session absente ou expirée. Reconnectez-vous.")
    en_attente = EN_ATTENTE.get(entree["conversation_id"])
    if en_attente is None or en_attente["id"] != entree["confirmation_id"]:
        return erreur(404, "INTROUVABLE", "Cette confirmation n'est plus en attente.")
    return conclure(entree["conversation_id"], entree["accepte"])


@app.get("/ia/documents")
def documents(authorization: str = Header("")):
    if role(authorization) != "rh":
        return erreur(403, "NON_AUTORISE", "Cette action est réservée au service RH.")
    return {"documents": DOCUMENTS}


@app.post("/ia/documents")
def ajouter(
    fichier: UploadFile,
    titre: str = Form(),
    type_document: str = Form(),
    categorie_personnel: str = Form(),
    version: int = Form(),
    date_effet: str = Form(),
    code: str | None = Form(None),
    remplacer: bool = Form(False),
    authorization: str = Header(""),
):
    if role(authorization) != "rh":
        return erreur(403, "NON_AUTORISE", "Cette action est réservée au service RH.")
    if not fichier.file.read():
        return erreur(422, "DOCUMENT_INVALIDE", "Le fichier est vide.")
    anciens = [document for document in DOCUMENTS if document["titre"] == titre or document["code"] == code]
    if anciens and not remplacer:
        return erreur(409, "DOCUMENT_EXISTANT", f"« {titre} » existe déjà. Confirmez pour ajouter cette version.")
    for ancien in anciens:
        ancien["en_vigueur"] = False
    document = {
        "code": anciens[0]["code"] if anciens else titre.upper().replace(" ", "-"),
        "titre": titre,
        "type_document": type_document,
        "categorie_personnel": categorie_personnel,
        "version": version,
        "date_effet": date_effet,
        "en_vigueur": date_effet <= date.today().isoformat(),
    }
    DOCUMENTS.append(document)
    return {"document": document, "documents": len(DOCUMENTS), "fragments": 99}


@app.post("/ia/documents/reindexer")
def reindexer(authorization: str = Header("")):
    if role(authorization) != "rh":
        return erreur(403, "NON_AUTORISE", "Cette action est réservée au service RH.")
    return {"documents": len(DOCUMENTS), "fragments": 99}


@app.get("/ia/sante")
def sante():
    return {
        "modele": {"nom": "faux-modele", "disponible": True},
        "index": {"disponible": True, "fragments": 99},
        "mcp": {"disponible": True, "outils": ["creer_demande_rh"]},
    }


if __name__ == "__main__":
    from base import connexion  # noqa: F401  (lit le fichier .env)

    uvicorn.run(app, host="127.0.0.1", port=8001)

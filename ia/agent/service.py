"""Fonctions appelées par les routes : envoyer un message, confirmer, préchauffer le modèle."""

import logging
import re
import time
from dataclasses import dataclass
from datetime import date

import httpx
import jwt
from groq import GroqError
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.types import Command
from ollama import ResponseError

from agent.calendrier import ecrire_anciennete, ecrire_date, ecrire_semaine, mois_complets, trouver_semaine
from agent.client_mcp import appeler_outil, decouvrir_outils
from agent.configuration import charger_modele, lier_outils
from agent.graphe import OUTIL_CREATION, PAS_ENCORE_CONFIRMEE, Contexte, ecrire_systeme, lire_question
from agent.outils import lister_outils_du_modele
from agent.prompts import ABSENT, QUESTION, RAPPEL, SEMAINE
from agent.schemas import AppelOutil, Confirmation, ReponseIA, Source
from configuration import SECRET_JWT

# Ollama arrêté, modèle absent, ou problème de clé ou de réseau avec Groq.
ERREURS_MODELE = (ConnectionError, httpx.HTTPError, ResponseError, GroqError)

JOURNAL = logging.getLogger(__name__)
OUI = {"oui", "oui je confirme", "je confirme", "oui confirme", "confirme", "ok", "d'accord", "oui merci"}
NON = {"non", "non merci", "annule", "non annule", "non je refuse"}
# Le modèle recopie parfois le nom du document : « [Source 1 : Politique de congés, section 7] ».
CITATION = re.compile(r" ?[\[(]Sources? (\d[^\[\]()]*)[\])]", re.I)
DANS_LA_PHRASE = re.compile(r"\b(selon|dans|la|le|par|voir)$", re.I)


class ErreurAgent(Exception):
    """Erreur prévue, avec un code et un message pour l'interface."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class Identite:
    """Employé connecté, lu dans le jeton signé."""

    jeton: str
    employe_id: int
    role: str


def lire_identite(jeton: str) -> Identite:
    """Vérifie la signature et la date du jeton."""
    try:
        contenu = jwt.decode(jeton, SECRET_JWT, algorithms=["HS256"], options={"require": ["exp"]})
        return Identite(jeton, int(contenu["employe_id"]), contenu["role"])
    except (jwt.InvalidTokenError, KeyError, ValueError) as erreur:
        raise ErreurAgent("NON_AUTORISE", "Session absente ou expirée. Reconnectez-vous.") from erreur


async def preparer_contexte(identite: Identite) -> Contexte:
    """Découvre les outils et lit le profil qui paramètre les prompts."""
    outils = await decouvrir_outils(identite.jeton)
    profil, mois = {"type_contrat": "inconnu", "anciennete": "inconnue"}, None
    contrat = await appeler_outil(outils, "consulter_dossier_employe", {"rubrique": "contrat"})
    if contrat["ok"] and contrat["donnees"]["elements"]:
        elements = contrat["donnees"]["elements"][0]
        mois = mois_complets(elements["date_embauche"], date.today())
        profil = {"type_contrat": elements["type_contrat"], "anciennete": ecrire_anciennete(mois)}
    return Contexte(identite.jeton, identite.role, charger_modele(), outils, profil, mois)


def configurer(identite: Identite, conversation_id: str) -> dict:
    """Sépare les conversations par employé : personne ne peut ouvrir celle d'un autre."""
    return {"configurable": {"thread_id": f"{identite.employe_id}:{conversation_id}"}}


def lire_numeros(citation: str) -> list[int]:
    """Lit les numéros au début d'une citation : « 1, 2, section 5 » donne 1 et 2."""
    numeros = []
    while trouve := re.match(r",? ?(?:et )?(?:Source )?(\d+)", citation, re.I):
        numeros.append(int(trouve.group(1)))
        citation = citation[trouve.end() :]
    return numeros


def nommer_sources(numeros: list[int], sources: list[dict], citees: list[int], phrase: str) -> list[str]:
    """Écrit le nom et les sections de chaque document cité. Les nouveaux numéros sont ajoutés à `citees`."""
    documents: dict[str, dict] = {}
    for numero in numeros:
        if not 1 <= numero <= len(sources):
            continue
        source = sources[numero - 1]
        groupe = documents.setdefault(source["document"], {"sections": [], "effet": ""})
        if numero in citees:
            groupe["sections"].append(f"section {source['section'].split('.')[0]}")
            continue
        citees.append(numero)
        effet = ecrire_date(date.fromisoformat(source["date_effet"])).split(" ", 1)[1]
        groupe["sections"].append(f"section {source['section']}")
        groupe["effet"] = f", en vigueur depuis le {effet}"
    noms = []
    for document, groupe in documents.items():
        # « Selon la Politique de congés [Source 1] » : le nom du document est déjà dans la phrase.
        debut = "" if document.lower() in phrase else f"{document}, "
        noms.append(debut + " et ".join(dict.fromkeys(groupe["sections"])) + groupe["effet"])
    return noms


def citer_sources(texte: str, sources: list[dict]) -> tuple[str, list[dict]]:
    """Remplace [Source 1] par le vrai nom du document, et garde seulement les sources citées."""
    if ABSENT.rstrip(".") in texte and not CITATION.search(texte):
        return f"{ABSENT} Contactez le service RH.", []
    citees: list[int] = []

    def remplacer(trouve: re.Match) -> str:
        avant = trouve.string[: trouve.start()]
        phrase = re.split(r"[.!?\n] ?", avant)[-1].lower()
        noms = " ; ".join(nommer_sources(lire_numeros(trouve.group(1)), sources, citees, phrase))
        if noms and DANS_LA_PHRASE.search(avant):
            return f" {noms}"
        return f" ({noms})" if noms else ""

    texte = CITATION.sub(remplacer, texte)
    # Sans numéro dans la réponse, on montre tous les passages lus par le modèle.
    gardees = [sources[numero - 1] for numero in citees] or sources
    uniques: dict[tuple, dict] = {}
    for source in gardees:
        uniques.setdefault((source["document"], source["section"]), source)
    return texte.strip(), list(uniques.values())


def ecrire_recapitulatif(demande: dict, bilan: list[str]) -> str:
    """Écrit la demande de confirmation avec les nombres calculés par le serveur."""
    recapitulatif = demande["recapitulatif"]
    lignes = [*bilan, f"Voici la demande : {demande['texte']}."]
    if recapitulatif["type"] == "conge":
        lignes.append(f"Jours décomptés : {recapitulatif['nombre_jours']:g}.")
        lignes.append(f"Solde de congé annuel après validation : {recapitulatif['solde_restant']:g} jours.")
    if recapitulatif["motif"]:
        lignes.append(f"Motif : {recapitulatif['motif']}.")
    lignes.append(f"Validation par : {recapitulatif['validateur']}.")
    if demande["regles"]:
        lignes.append(f"Toutes les règles sont respectées [Source {', '.join(map(str, demande['regles']))}].")
    lignes.append("Confirmez-vous cette demande ?")
    return "\n".join(lignes)


async def lire_reponse(graphe, reglages: dict) -> ReponseIA:
    """Prépare la réponse au format du contrat, à partir de l'état du graphe."""
    etat = (await graphe.aget_state(reglages)).values
    confirmation = None
    if etat["a_confirmer"]:
        demande = etat["a_confirmer"][0]
        confirmation = Confirmation(**demande["recapitulatif"])
        texte = ecrire_recapitulatif(demande, etat["bilan"])
    else:
        # Le modèle mélange les guillemets droits et français.
        texte = re.sub(r'"([^"\n]+)"', r"« \1 »", etat["messages"][-1].text)
    texte, sources = citer_sources(texte, etat["sources"])
    return ReponseIA(
        reponse=texte,
        sources=[Source(**source) for source in sources],
        outils=[AppelOutil(**trace) for trace in etat["traces"]],
        confirmation=confirmation,
    )


async def executer(graphe, entree, reglages: dict, contexte: Contexte) -> ReponseIA:
    """Lance le graphe jusqu'à la réponse ou jusqu'à la pause."""
    debut = time.perf_counter()
    try:
        await graphe.ainvoke(entree, reglages, context=contexte)
    except ERREURS_MODELE as erreur:
        JOURNAL.warning("Modèle inaccessible : %r", erreur)
        message = "Le modèle de langage est indisponible. Vérifiez qu'Ollama est lancé, puis réessayez."
        raise ErreurAgent("MODELE_INDISPONIBLE", message) from erreur
    JOURNAL.info("Réponse en %.1f s", time.perf_counter() - debut)
    return await lire_reponse(graphe, reglages)


def attend_une_precision(messages: list) -> bool:
    """Dit si l'assistant vient de poser une question à l'employé."""
    return bool(messages) and isinstance(messages[-1], AIMessage) and messages[-1].text.rstrip().endswith("?")


async def envoyer_message(graphe, identite: Identite, conversation_id: str, message: str) -> ReponseIA:
    """Traite une phrase de l'employé."""
    reglages = configurer(identite, conversation_id)
    etat = (await graphe.aget_state(reglages)).values
    en_attente, precedents = etat.get("a_confirmer", []), etat.get("messages", [])
    precision = attend_une_precision(precedents)
    reponse = message.lower().strip(" .!").replace("’", "'").replace(",", "")
    if en_attente and reponse in OUI | NON:
        identifiant = en_attente[0]["recapitulatif"]["id"]
        return await confirmer(graphe, identite, conversation_id, identifiant, reponse in OUI)
    if reponse in NON and precision:
        # Un « non » arrête la discussion : le modèle reposait la même question.
        texte = "D'accord, rien n'a été créé."
        echange = [HumanMessage(f"{message}\n"), AIMessage(texte)]
        vide = {"sources": [], "traces": [], "a_confirmer": [], "bilan": []}
        await graphe.aupdate_state(reglages, {"messages": echange, **vide}, as_node="conclusion")
        return ReponseIA(reponse=texte, sources=[], outils=[], confirmation=None)
    if reponse in OUI | NON and not precision:
        texte = "Aucune demande n'attend votre réponse. Que souhaitez-vous faire ?"
        return ReponseIA(reponse=texte, sources=[], outils=[], confirmation=None)

    contexte = await preparer_contexte(identite)
    # Un nouveau message remplace la demande en attente : elle n'est pas créée.
    abandons = [
        ToolMessage(
            f"{PAS_ENCORE_CONFIRMEE} : {demande['texte']}.",
            tool_call_id=demande["appel_id"],
            name=OUTIL_CREATION,
        )
        for demande in en_attente
    ]
    depart = ""
    texte = QUESTION.format(question=message, **contexte.profil)
    if precision:
        depart = " ".join(lire_question(precedents).split())
        texte += RAPPEL.format(demande=depart)
    lundi = trouver_semaine(message, date.today()) or trouver_semaine(depart, date.today())
    if lundi:
        texte += SEMAINE.format(semaine=ecrire_semaine(lundi))
    question = HumanMessage(texte)
    entree = {"messages": [*abandons, question], "sources": [], "traces": [], "a_confirmer": [], "bilan": []}
    return await executer(graphe, entree, reglages, contexte)


async def confirmer(graphe, identite: Identite, conversation_id: str, confirmation_id: str, accepte: bool) -> ReponseIA:
    """Reprend le graphe après le « oui » ou le « non » de l'employé."""
    reglages = configurer(identite, conversation_id)
    en_attente = (await graphe.aget_state(reglages)).values.get("a_confirmer", [])
    if not en_attente or en_attente[0]["recapitulatif"]["id"] != confirmation_id:
        raise ErreurAgent("INTROUVABLE", "Cette confirmation n'est plus en attente.")
    # Le modèle n'est pas utilisé ici : la réponse est immédiate.
    contexte = Contexte(identite.jeton, identite.role, charger_modele(), {}, {})
    return await executer(graphe, Command(resume=accepte), reglages, contexte)


def creer_jeton_service() -> str:
    """Signe un jeton d'une minute, sans employé réel : il sert seulement à lire la liste des outils."""
    contenu = {"sub": "ia", "employe_id": 0, "role": "employe", "exp": time.time() + 60}
    return jwt.encode(contenu, SECRET_JWT, "HS256")


async def prechauffer() -> None:
    """Fait lire la consigne une seule fois au modèle, au démarrage du service.

    Le message commencé par l'assistant place la sauvegarde d'Ollama juste à la fin de la consigne.
    Chaque nouvelle question reprend à cet endroit, au lieu de tout relire.
    """
    outils = lister_outils_du_modele(await decouvrir_outils(creer_jeton_service()))
    try:
        await lier_outils(charger_modele(), outils).ainvoke([ecrire_systeme(), AIMessage("B")])
        JOURNAL.info("Modèle prêt.")
    except ERREURS_MODELE as erreur:
        JOURNAL.warning("Préchauffage impossible : %r", erreur)

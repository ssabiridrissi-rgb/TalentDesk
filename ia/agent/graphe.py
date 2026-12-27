"""Agent LangGraph : le modèle choisit les outils, le code contrôle et bloque l'écriture.

modele → outils → modele → … → fin
            ↓
      confirmation (pause) → conclusion → fin
"""

import asyncio
import json
import re
import uuid
from dataclasses import dataclass
from datetime import date
from typing import Annotated, TypedDict

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import BaseTool
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.runtime import Runtime
from langgraph.types import interrupt
from pydantic import ValidationError

from agent.calendrier import (
    choisir_annee,
    corriger_jours,
    decaler_periode,
    decrire_calendrier,
    donne_tous_les_jours,
    ecrire_date,
)
from agent.client_mcp import appeler_outil, decouvrir_outils
from agent.configuration import lier_outils
from agent.outils import (
    OUTIL_CONTROLE,
    OUTIL_CREATION,
    OUTILS_DOCUMENTS,
    SOLUTIONS,
    chercher_passages,
    chercher_regles,
    lister_outils_du_modele,
)
from agent.prompts import COMPARER, EXPLIQUER, RELANCE, RESUMER, SYSTEME
from agent.schemas import Confirmation, DemandeRH
from rag.recherche import construire_contexte, lister_sources

APPELS_MAX = 5
TOURS_PAR_BLOC = 3
AFFIRME_UNE_ABSENCE = re.compile(
    r"ne (trouve|sais|connais|dispose|peux pas déterminer)|n'ai pas (d'|l')|documents RH", re.I
)
ANNONCE_UNE_ACTION = re.compile(
    r"\bje (prépare|crée|lance|soumets|transmets|procède|pose|fais|vais|cherche|recherche)\b"
    r"|demande(?:(?! ne | n')[^.]){0,60}(créée|envoyée|soumise|enregistrée)",
    re.I,
)
ANNONCE_UNE_DEMANDE = re.compile(
    r"(?<!que )\bje (la |le |les |vous |l')?(prépare|crée|lance|soumets|transmets|enregistre|pose)\b"
    r"|\bje vais (la |le |les |vous |l')?(préparer|créer|lancer|soumettre|transmettre|enregistrer|poser)\b",
    re.I,
)
CROIT_DEJA_ENVOYEE = re.compile(r"déjà (été )?(envoy|soumi|cré|transmi)|(pas|plus) (être )?(la )?modifi", re.I)
DEMANDE_UN_ENVOI = re.compile(
    r"\b(soumets|envoie|transmets|fais|crée|pose)([- ](la|le)\b(?! \w)| (la|ma|cette) demande\b)", re.I
)
DEMANDE_UN_DROIT = re.compile(r"\b(droit|éligible|autorisé)", re.I)
REFUSE_UN_AUTRE_DOSSIER = re.compile(r"accès qu'à votre|pas accès au dossier", re.I)
PAS_ENCORE_CONFIRMEE = "Pas encore confirmée, rien n'a été créé"
DEMANDE_UNE_INSCRIPTION = re.compile(r"inscris|inscrire|mon inscription", re.I)
DEMANDE_UN_CONGE = re.compile(
    r"\bje (veux|voudrais|souhaite|demande|pense|compte) (un|mon|des|prendre|poser)\b|\bpose", re.I
)
PARLE_DE_SON_SOLDE = re.compile(r"\bmon solde|\bme (reste|restera)", re.I)
DEMANDE_DE_DEPART = re.compile(r"Sa demande de départ : « (.*?) »\. Traite")
CONDITION_ANCIENNETE = re.compile(r"(\d+) mois d'ancienneté")
DONNE_UN_CHIFFRE = re.compile(r"\d+ ?(%|(heure|jour|semaine|mois|an|année|dirham)s?\b)", re.I)


@dataclass
class Contexte:
    """Informations d'un seul appel. Elles ne sont jamais enregistrées ni montrées au modèle."""

    jeton: str
    role: str
    modele: BaseChatModel
    outils: dict[str, BaseTool]
    profil: dict[str, str]
    mois_anciennete: int | None = None


class Etat(TypedDict):
    """Mémoire d'une conversation."""

    messages: Annotated[list[AnyMessage], add_messages]
    # Les listes suivantes repartent de zéro à chaque message de l'employé.
    sources: list[dict]
    traces: list[dict]
    a_confirmer: list[dict]
    bilan: list[str]


def garder_derniers_tours(messages: list[AnyMessage]) -> list[AnyMessage]:
    """Oublie les vieux échanges par blocs de trois, pour ne pas tout relire à chaque message."""
    debuts = [n for n, message in enumerate(messages) if isinstance(message, HumanMessage)]
    premier = (len(debuts) - 1) // TOURS_PAR_BLOC * TOURS_PAR_BLOC - 1
    return messages[debuts[premier] :] if premier > 0 else messages


def compter_appels(messages: list[AnyMessage]) -> int:
    """Compte les réponses du modèle depuis le dernier message de l'employé."""
    nombre = 0
    for message in reversed(messages):
        if isinstance(message, HumanMessage):
            break
        nombre += isinstance(message, AIMessage)
    return nombre


def lire_message(messages: list[AnyMessage]) -> str:
    """Retrouve le dernier message de l'employé, avec le profil et le rappel ajoutés par le code."""
    return next(message for message in reversed(messages) if isinstance(message, HumanMessage)).text


def lire_question(messages: list[AnyMessage]) -> str:
    """Retrouve la phrase de l'employé, sans la dernière ligne ajoutée par le code."""
    return lire_message(messages).rsplit("\n", 1)[0]


def lire_depart(messages: list[AnyMessage]) -> str:
    """Retrouve la demande de départ, quand l'employé répond à une question de l'assistant."""
    trouve = DEMANDE_DE_DEPART.search(lire_message(messages))
    return trouve.group(1) if trouve else ""


def repond_sans_verifier(question: str, reponse: str) -> bool:
    """Repère une réponse donnée sans outil. Le modèle peut alors inventer une règle."""
    if REFUSE_UN_AUTRE_DOSSIER.search(reponse):
        return False
    if AFFIRME_UNE_ABSENCE.search(reponse):
        return True
    # Une réponse sans outil doit être une question à l'employé, sans chiffre inventé.
    pose_une_question = "?" in question
    affirme = not reponse.rstrip().endswith("?")
    chiffre = bool(DONNE_UN_CHIFFRE.search(reponse))
    return pose_une_question + affirme + chiffre >= 2


def doit_etre_relance(question: str, reponse: AIMessage, traces: list[dict], modifie: bool = False) -> bool:
    """Repère une action annoncée sans outil, ou une question sur le type de congé ou les dates déjà donnés."""
    if reponse.tool_calls or any(trace["nom"] in (OUTIL_CONTROLE, OUTIL_CREATION) for trace in traces):
        return False
    if ANNONCE_UNE_DEMANDE.search(reponse.text) or (modifie and CROIT_DEJA_ENVOYEE.search(reponse.text)):
        # Aucune demande n'a été préparée pendant ce message : l'employé croirait que la sienne est partie.
        return True
    if any(trace["succes"] for trace in traces):
        return False
    # Avec des dates, la demande est complète : le type est annuel si l'employé n'a rien précisé.
    type_inutile = bool(re.search(r"\d", question)) and "type de congé" in reponse.text
    dates_inutiles = donne_tous_les_jours(question) and bool(re.search(r"\b(dates?|quels jours)\b", reponse.text, re.I))
    return type_inutile or dates_inutiles or bool(ANNONCE_UNE_ACTION.search(reponse.text))


def choisir_verification(question: str) -> dict:
    """Choisit l'outil lancé par le code : le solde pour un congé, sinon les documents."""
    if PARLE_DE_SON_SOLDE.search(question) or (DEMANDE_UN_CONGE.search(question) and "?" not in question):
        appel = {"name": "consulter_dossier_employe", "args": {"rubrique": "soldes"}}
    else:
        appel = {"name": "rechercher_documents", "args": {"question": question}}
    return {**appel, "id": str(uuid.uuid4())}


def lire_demandes_abandonnees(messages: list[AnyMessage]) -> list[dict]:
    """Retrouve les demandes en attente auxquelles l'employé a répondu autrement que par « oui » ou « non »."""
    dernier = max((n for n, message in enumerate(messages) if isinstance(message, HumanMessage)), default=0)
    identifiants = set()
    for message in reversed(messages[:dernier]):
        if not isinstance(message, ToolMessage):
            appels = message.tool_calls if isinstance(message, AIMessage) else []
            return [appel["args"] for appel in appels if appel["id"] in identifiants]
        if message.text.startswith(PAS_ENCORE_CONFIRMEE):
            identifiants.add(message.tool_call_id)
    return []


def reprendre_demande(question: str, abandonnees: list[dict]) -> dict | None:
    """Prépare à nouveau la demande en attente : « un jour plus tôt » change ses dates, « soumets-la » la garde."""
    if len(abandonnees) != 1 or PARLE_DE_SON_SOLDE.search(question):
        return None
    parametres = dict(abandonnees[0])
    if parametres["type"] == "conge" and parametres.get("dates"):
        jours = [date.fromisoformat(jour) for jour in parametres["dates"]]
        periode = decaler_periode(min(jours), max(jours), question)
        if periode:
            parametres["dates"] = [jour.isoformat() for jour in periode]
            return {"name": OUTIL_CREATION, "args": parametres, "id": str(uuid.uuid4())}
    # Avec un chiffre, l'employé change peut-être les dates : le modèle doit lire la phrase.
    if DEMANDE_UN_ENVOI.search(question) and not re.search(r"\d", question):
        return {"name": OUTIL_CREATION, "args": parametres, "id": str(uuid.uuid4())}
    return None


def trouver_demande(question: str, traces: list[dict], modifie: bool = False) -> dict | None:
    """Prépare la demande déjà écrite par l'employé, si le modèle a seulement cherché ou calculé.

    modifie : « Et si je pars un jour plus tôt ? » change la demande en attente, donc la nouvelle est préparée aussi.
    """
    if not traces or not traces[-1]["succes"]:
        return None
    outil, donnees, recus = traces[-1]["nom"], traces[-1]["resultat"]["donnees"], traces[-1]["parametres"]
    if outil == "rechercher_formations" and DEMANDE_UNE_INSCRIPTION.search(question):
        if len(donnees["sessions"]) != 1:
            return None
        parametres = {"type": "formation", "dates": [], "session_id": donnees["sessions"][0]["id"]}
    elif outil == "calculer_conges" and (
        (modifie and not PARLE_DE_SON_SOLDE.search(question))
        or (DEMANDE_UN_CONGE.search(question) and "?" not in question)
    ):
        dates = [recus["date_debut"], recus["date_fin"]]
        parametres = {"type": "conge", "dates": dates, "sous_type": recus["type_conge"]}
    else:
        return None
    return {"name": OUTIL_CREATION, "args": parametres, "id": str(uuid.uuid4())}


def completer_droit(question: str, reponse: AIMessage) -> None:
    """« Ai-je droit à… ? » demande aussi la règle : le dossier dit seulement ce qui a déjà été fait."""
    noms = [appel["name"] for appel in reponse.tool_calls]
    rubriques = [appel["args"].get("rubrique") for appel in reponse.tool_calls]
    if DEMANDE_UN_DROIT.search(question) and noms == ["consulter_dossier_employe"] and rubriques != ["soldes"]:
        appel = {"name": "rechercher_documents", "args": {"question": question}, "id": str(uuid.uuid4())}
        reponse.tool_calls.append({**appel, "type": "tool_call"})


def ecrire_systeme() -> SystemMessage:
    """Prépare la consigne générale, identique pour toute la journée."""
    return SystemMessage(SYSTEME.format(calendrier=decrire_calendrier(date.today())))


async def interroger_modele(etat: Etat, runtime: Runtime[Contexte]) -> dict:
    """Le modèle répond, ou choisit les outils à appeler."""
    contexte = runtime.context
    if compter_appels(etat["messages"]) >= APPELS_MAX:
        texte = "Je n'arrive pas à terminer cette demande. Reformulez-la, ou contactez le service RH."
        return {"messages": [AIMessage(texte)]}
    question = lire_question(etat["messages"])
    abandonnees = lire_demandes_abandonnees(etat["messages"])
    demande = trouver_demande(question, etat["traces"], bool(abandonnees))
    if not etat["traces"]:
        demande = reprendre_demande(question, abandonnees)
    if demande:
        # Le modèle demandait encore « voulez-vous que je fasse la demande ? ». Le « oui » reste obligatoire.
        return {"messages": [AIMessage("", tool_calls=[demande])]}
    modele = lier_outils(contexte.modele, lister_outils_du_modele(contexte.outils))
    messages = [ecrire_systeme(), *garder_derniers_tours(etat["messages"])]
    reponse = await modele.ainvoke(messages)
    if doit_etre_relance(question, reponse, etat["traces"], bool(abandonnees)):
        # Le modèle dit « je prépare la demande » sans appeler d'outil : on le relance une seule fois.
        reponse = await modele.ainvoke([*messages, reponse, HumanMessage(RELANCE)])
        if not reponse.tool_calls and ANNONCE_UNE_ACTION.search(reponse.text):
            reponse = AIMessage("Rien n'a été fait. Pouvez-vous reformuler votre demande ?")
    if not reponse.tool_calls and not etat["traces"] and repond_sans_verifier(question, reponse.text):
        # Le modèle répond sans avoir cherché : le code lance la vérification.
        reponse = AIMessage("", id=reponse.id, tool_calls=[choisir_verification(question)])
    if not etat["traces"]:
        completer_droit(question, reponse)
    return {"messages": [reponse]}


def tracer(nom: str, parametres: dict, resultat: dict) -> dict:
    """Garde un appel d'outil pour l'afficher dans l'interface."""
    return {"nom": nom, "parametres": parametres, "resultat": resultat, "succes": resultat.get("ok", False)}


def tracer_recherche(nom: str, parametres: dict, passages: list) -> dict:
    """Garde les titres des passages trouvés."""
    trouves = [f"{fragment.metadata['document']}, {fragment.metadata['section']}" for fragment, _score in passages]
    return tracer(nom, parametres, {"ok": True, "donnees": {"passages": trouves}})


def verifier_anciennete(passages: list, mois: int | None) -> str:
    """Compare l'ancienneté aux durées écrites dans les passages : le modèle jugeait 62 mois inférieur à 12."""
    if mois is None:
        return ""
    textes = " ".join(fragment.page_content for fragment, _score in passages)
    durees = sorted({int(duree) for duree in CONDITION_ANCIENNETE.findall(textes)})
    lignes = [
        f"« {duree} mois d'ancienneté » : condition {'remplie' if mois >= duree else 'non remplie'}."
        for duree in durees
    ]
    return f"Déjà vérifié pour cet employé ({mois} mois) : {' '.join(lignes)}\n" if lignes else ""


async def lire_documents(appel: dict, question: str, listes: dict[str, list], contexte: Contexte) -> str:
    """Cherche dans les documents et prépare le prompt « expliquer » ou « comparer »."""
    sources, traces = listes["sources"], listes["traces"]
    nom, parametres = appel["name"], appel["args"]
    comparer = nom == "comparer_dispositifs"
    champs = ("premier", "deuxieme") if comparer else ("question",)
    if not all(parametres.get(champ) for champ in champs):
        message = f"Paramètres obligatoires : {', '.join(champs)}."
        erreur = {"code": "PARAMETRES_INVALIDES", "message": message}
        traces.append(tracer(nom, parametres, {"ok": False, "erreur": erreur}))
        return message

    recherches = [str(parametres[champ]) for champ in champs]
    if not comparer and question not in recherches:
        # Le modèle oublie parfois un mot important : on cherche aussi avec la phrase de l'employé.
        recherches.append(question)
    passages = await asyncio.to_thread(chercher_passages, recherches, contexte.role)
    valeurs = {
        "contexte": construire_contexte(passages, debut=len(sources) + 1) or "Aucun passage trouvé.",
        "date_du_jour": ecrire_date(date.today()),
        "conditions": verifier_anciennete(passages, contexte.mois_anciennete),
        **contexte.profil,
    }
    sources += lister_sources(passages)
    traces.append(tracer_recherche(nom, parametres, passages))
    if comparer:
        return COMPARER.format(premier=recherches[0], deuxieme=recherches[1], **valeurs)
    # Le modèle cherche avec ses mots, mais il répond à la vraie phrase de l'employé.
    return EXPLIQUER.format(question=question, **valeurs)


async def controler_demande(demande: DemandeRH, traces: list[dict], contexte: Contexte) -> tuple[dict, list[dict]]:
    """Demande au serveur de contrôler sans créer. Renvoie le calcul et la liste des problèmes."""
    parametres = demande.parametres()
    resultat = await appeler_outil(contexte.outils, OUTIL_CONTROLE, parametres)
    trace = tracer(OUTIL_CONTROLE, parametres, resultat)
    traces.append(trace)
    if not resultat["ok"]:
        return {}, [resultat["erreur"]]
    problemes = resultat["donnees"]["anomalies"]
    trace["succes"] = not problemes
    return resultat["donnees"], problemes


async def decrire_session(demande: DemandeRH, contexte: Contexte) -> tuple[str, list[str]]:
    """Retrouve le titre et les dates de la session, pour un récapitulatif lisible."""
    resultat = await appeler_outil(contexte.outils, "rechercher_formations", {})
    sessions = resultat["donnees"]["sessions"] if resultat["ok"] else []
    for session in sessions:
        if session["id"] == demande.session_id:
            debut, fin = (ecrire_date(date.fromisoformat(session[champ])) for champ in ("date_debut", "date_fin"))
            texte = f"inscription à la formation « {session['titre']} », du {debut} au {fin}"
            return texte, [session["date_debut"], session["date_fin"]]
    return demande.ecrire(), []


async def preparer_demande(appel: dict, listes: dict[str, list], contexte: Contexte) -> str | None:
    """Contrôle une demande et la met en attente. Si elle n'est pas conforme, renvoie le texte à expliquer."""
    try:
        demande = DemandeRH(**appel["args"])
    except ValidationError as erreur:
        champs = ", ".join(str(detail["loc"][0]) for detail in erreur.errors())
        message = f"Informations absentes ou incorrectes : {champs}. Demande-les à l'employé."
        resultat = {"ok": False, "erreur": {"code": "PARAMETRES_INVALIDES", "message": message}}
        listes["traces"].append(tracer(OUTIL_CREATION, appel["args"], resultat))
        return message

    calcul, problemes = await controler_demande(demande, listes["traces"], contexte)
    if not calcul:
        # Le contrôle n'a pas eu lieu : on ne donne aucune règle, pour que le modèle n'invente pas une autre raison.
        listes["bilan"].append(f"Rien n'a été créé : {demande.ecrire()}. {problemes[0]['message']}")
        return (
            f"Rien n'a été créé. Seule raison : {problemes[0]['message']} Dis-le à l'employé et demande ce qui manque."
        )
    texte, dates = demande.ecrire(), [jour.isoformat() for jour in demande.dates]
    if demande.type == "formation":
        texte, dates = await decrire_session(demande, contexte)
    raisons = " ".join(probleme["message"] for probleme in problemes)
    codes = [probleme["code"] for probleme in problemes]
    passages = await asyncio.to_thread(chercher_regles, demande, contexte.role, codes, raisons)
    numero = len(listes["sources"]) + 1
    listes["sources"] += lister_sources(passages)
    listes["traces"].append(
        tracer_recherche("rechercher_documents", {"question": f"règles : {demande.type}"}, passages)
    )
    if problemes:
        numeros = ", ".join(str(numero + rang) for rang in range(len(passages)))
        regles = f" Voir [Source {numeros}]." if passages else ""
        listes["bilan"].append(f"Demande non conforme, rien n'a été créé : {texte}. {raisons}{regles}")
        return RESUMER.format(
            demande=texte,
            problemes=raisons,
            solutions=" ; ".join(SOLUTIONS[code] for code in codes if code in SOLUTIONS) or "contacter le service RH",
            contexte=construire_contexte(passages, debut=numero),
            date_du_jour=ecrire_date(date.today()),
            **contexte.profil,
        )

    recapitulatif = Confirmation(
        id=str(uuid.uuid4()),
        type=demande.type,
        dates=dates,
        nombre_jours=calcul["nombre_jours"],
        solde_restant=calcul["solde_restant"],
        motif=demande.motif,
        validateur=calcul["validateur"],
    )
    listes["a_confirmer"].append(
        {
            "appel_id": appel["id"],
            "parametres": demande.parametres(),
            "texte": texte,
            "regles": list(range(numero, numero + len(passages))),
            "recapitulatif": recapitulatif.model_dump(),
        }
    )
    return None


def corriger_dates(appel: dict, question: str, depart: str) -> None:
    """Corrige les dates d'une demande ou d'un calcul : l'année oubliée, puis les jours nommés par l'employé."""
    parametres = appel["args"]

    def corriger(dates: list[str]) -> list[str]:
        return corriger_jours(choisir_annee(dates, question, date.today()), question, depart)

    if appel["name"] == OUTIL_CREATION and isinstance(parametres.get("dates"), list):
        parametres["dates"] = corriger(parametres["dates"])
    elif appel["name"] == "calculer_conges" and {"date_debut", "date_fin"} <= parametres.keys():
        dates = [parametres["date_debut"], parametres["date_fin"]]
        parametres["date_debut"], parametres["date_fin"] = corriger(dates)


def completer_attestation(appel: dict, message: str) -> None:
    """Ajoute le type d'attestation écrit par l'employé, si le modèle l'a oublié."""
    parametres = appel["args"]
    if parametres.get("type") == "attestation" and not parametres.get("sous_type"):
        types = set(re.findall(r"\b(travail|salaire)\b", message.lower()))
        if len(types) == 1:
            parametres["sous_type"] = types.pop()


def corriger_modalite(appel: dict) -> None:
    """Le modèle écrit parfois « à distance » ou « présentiel » : le serveur attend « distance » ou « presentiel »."""
    modalite = str(appel["args"].get("modalite") or "").lower()
    if "distance" in modalite or "ligne" in modalite:
        appel["args"]["modalite"] = "distance"
    elif "sentiel" in modalite:
        appel["args"]["modalite"] = "presentiel"


async def executer_outils(etat: Etat, runtime: Runtime[Contexte]) -> dict:
    """Exécute les outils choisis. Une demande est seulement contrôlée et mise en attente."""
    contexte = runtime.context
    listes = {"sources": [*etat["sources"]], "traces": [*etat["traces"]], "a_confirmer": [], "bilan": []}
    # Le message du modèle est enregistré à nouveau, avec les dates corrigées.
    messages = [etat["messages"][-1]]
    question, depart = lire_question(etat["messages"]), lire_depart(etat["messages"])
    for appel in etat["messages"][-1].tool_calls:
        corriger_dates(appel, question, depart)
        completer_attestation(appel, lire_message(etat["messages"]))
        corriger_modalite(appel)
        if appel["name"] in OUTILS_DOCUMENTS:
            texte = await lire_documents(appel, question, listes, contexte)
        elif appel["name"] == OUTIL_CREATION:
            texte = await preparer_demande(appel, listes, contexte)
        else:
            resultat = await appeler_outil(contexte.outils, appel["name"], appel["args"])
            texte = json.dumps(resultat, ensure_ascii=False)
            listes["traces"].append(tracer(appel["name"], appel["args"], resultat))
        # Une demande en attente reçoit sa réponse après la confirmation.
        if texte is not None:
            messages.append(ToolMessage(texte, tool_call_id=appel["id"], name=appel["name"]))
    return {"messages": messages, **listes}


async def demander_confirmation(etat: Etat, runtime: Runtime[Contexte]) -> dict:
    """Met le graphe en pause. La demande est créée seulement si l'employé accepte."""
    demande, *suite = etat["a_confirmer"]
    # Tout ce qui suit s'exécute seulement après la réponse de l'employé.
    accepte = interrupt(demande["recapitulatif"])
    traces, identifiant = list(etat["traces"]), demande["appel_id"]
    if accepte is not True:
        resume = f"Demande annulée, rien n'a été créé : {demande['texte']}."
    else:
        outils = await decouvrir_outils(runtime.context.jeton, demande["recapitulatif"]["id"])
        resultat = await appeler_outil(outils, OUTIL_CREATION, demande["parametres"])
        traces.append(tracer(OUTIL_CREATION, demande["parametres"], resultat))
        if resultat["ok"]:
            donnees = resultat["donnees"]
            resume = (
                f"Demande {donnees['numero']} créée : {demande['texte']}. "
                f"Elle est en attente de validation par : {donnees['validateur']}."
            )
        else:
            resume = f"Demande non créée : {demande['texte']}. {resultat['erreur']['message']}"
    return {
        "messages": [ToolMessage(resume, tool_call_id=identifiant, name=OUTIL_CREATION)],
        "traces": traces,
        "a_confirmer": suite,
        # Le bilan d'avant est déjà affiché avec le récapitulatif : on écrit seulement ce qui vient de se passer.
        "bilan": [resume],
        "sources": etat["sources"] if suite else [],
    }


def conclure(etat: Etat) -> dict:
    """Écrit le résultat sans le modèle : c'est immédiat, et le numéro est toujours exact."""
    return {"messages": [AIMessage("\n".join(etat["bilan"]))]}


def apres_modele(etat: Etat) -> str:
    """Continue avec les outils si le modèle en a demandé."""
    return "outils" if etat["messages"][-1].tool_calls else END


def apres_outils(etat: Etat) -> str:
    """Passe à la confirmation si une demande est prête."""
    return "confirmation" if etat["a_confirmer"] else "modele"


def apres_confirmation(etat: Etat) -> str:
    """Chaque demande est confirmée séparément."""
    return "confirmation" if etat["a_confirmer"] else "conclusion"


def construire_graphe(memoire):
    """Assemble les étapes de l'agent avec sa mémoire."""
    graphe = StateGraph(Etat, context_schema=Contexte)
    graphe.add_node("modele", interroger_modele)
    graphe.add_node("outils", executer_outils)
    graphe.add_node("confirmation", demander_confirmation)
    graphe.add_node("conclusion", conclure)
    graphe.add_edge(START, "modele")
    graphe.add_conditional_edges("modele", apres_modele, ["outils", END])
    graphe.add_conditional_edges("outils", apres_outils, ["confirmation", "modele"])
    graphe.add_conditional_edges("confirmation", apres_confirmation, ["confirmation", "conclusion"])
    graphe.add_edge("conclusion", END)
    return graphe.compile(checkpointer=memoire)

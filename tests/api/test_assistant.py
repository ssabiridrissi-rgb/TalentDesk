"""Relais vers le service IA, historique des conversations et journal."""

from datetime import datetime

import pytest

from base.modeles import AppelMCP, Conversation, JournalAgent, Message
from tests.api.conftest import verifier_erreur
from tests.conftest import KARIM, NADIA

CONGE = "Je veux un congé du 5 au 9 avril"


def dire(client, message: str, conversation: str | None = None):
    return client.post("/api/assistant/messages", json={"conversation_id": conversation, "message": message})


def cliquer(client, conversation: str, confirmation: str, accepte: bool):
    entree = {"conversation_id": conversation, "confirmation_id": confirmation, "accepte": accepte}
    return client.post("/api/assistant/confirmations", json=entree)


def lire(client, conversation: str) -> list[dict]:
    return client.get(f"/api/conversations/{conversation}").json()["messages"]


def outils_du_journal(base) -> list[str]:
    with base.lire() as session:
        return [ligne.outil for ligne in session.query(JournalAgent).order_by(JournalAgent.id)]


def test_une_question_garde_la_reponse_les_sources_et_les_outils(karim, ia):
    reponse = dire(karim, "Quel préavis pour une semaine de congé ?").json()
    message = reponse["message"]
    assert (message["auteur"], message["confirmation"], message["confirmation_etat"]) == ("assistant", None, None)
    assert message["sources"] == [ia.SOURCE]
    assert message["outils"] == [ia.LECTURE]
    assert message["duree_ms"] >= 0

    question, relue = lire(karim, reponse["conversation_id"])
    assert (question["auteur"], question["texte"]) == ("employe", "Quel préavis pour une semaine de congé ?")
    assert relue == message
    liste = karim.get("/api/conversations").json()["conversations"]
    assert [(ligne["id"], ligne["titre"]) for ligne in liste] == [
        (reponse["conversation_id"], "Quel préavis pour une semaine de congé ?")
    ]


def test_la_suite_reste_dans_la_meme_conversation(karim, ia):
    conversation = dire(karim, "Bonjour").json()["conversation_id"]
    assert dire(karim, "Et ensuite ?", conversation).json()["conversation_id"] == conversation
    assert len(lire(karim, conversation)) == 4


def test_le_oui_est_enregistre_et_journalise_une_seule_fois(karim, ia, base):
    premiere = dire(karim, CONGE).json()
    assert premiere["message"]["confirmation_etat"] == "en_attente"
    confirmation = premiere["message"]["confirmation"]["id"]
    fin = cliquer(karim, premiere["conversation_id"], confirmation, True).json()["message"]
    assert "DEM-0021" in fin["texte"]
    assert fin["duree_ms"] is None
    # Le service IA renvoie aussi les outils d'avant le « oui » : on ne les compte pas deux fois.
    assert fin["outils"] == [ia.CREATION]
    assert outils_du_journal(base) == ["consulter_dossier_employe", "verifier_demande_rh", "creer_demande_rh"]
    assert lire(karim, premiere["conversation_id"])[1]["confirmation_etat"] == "acceptee"
    verifier_erreur(cliquer(karim, premiere["conversation_id"], confirmation, True), 404, "INTROUVABLE")


def test_le_non_est_enregistre(karim, ia, base):
    premiere = dire(karim, CONGE).json()
    fin = cliquer(karim, premiere["conversation_id"], premiere["message"]["confirmation"]["id"], False).json()
    assert fin["message"]["outils"] == []
    assert lire(karim, premiere["conversation_id"])[1]["confirmation_etat"] == "refusee"
    assert "creer_demande_rh" not in outils_du_journal(base)


def test_oui_ou_non_ecrit_dans_le_chat(karim, ia):
    for texte, etat in (("Oui", "acceptee"), ("Non.", "refusee"), (CONGE, "remplacee"), ("Bonjour", "remplacee")):
        conversation = dire(karim, CONGE).json()["conversation_id"]
        dire(karim, texte, conversation)
        assert lire(karim, conversation)[1]["confirmation_etat"] == etat, texte


def test_deux_demandes_confirmees_l_une_apres_l_autre(karim, ia, base):
    premiere = dire(karim, CONGE).json()
    conversation = premiere["conversation_id"]
    ia.EN_ATTENTE[conversation]["suite"] = {**ia.EN_ATTENTE[conversation], "id": "deux", "deuxieme": True}
    suite = cliquer(karim, conversation, premiere["message"]["confirmation"]["id"], True).json()["message"]
    assert (suite["confirmation"]["id"], suite["confirmation_etat"]) == ("deux", "en_attente")
    fin = cliquer(karim, conversation, "deux", True).json()["message"]
    assert fin["outils"] == [ia.CREATION]
    assert outils_du_journal(base).count("creer_demande_rh") == 2
    assert outils_du_journal(base).count("verifier_demande_rh") == 1


def test_une_confirmation_perdue_par_le_service_ia_n_est_plus_proposee(karim, ia):
    premiere = dire(karim, CONGE).json()
    ia.EN_ATTENTE.clear()
    perdue = cliquer(karim, premiere["conversation_id"], premiere["message"]["confirmation"]["id"], True)
    verifier_erreur(perdue, 404, "INTROUVABLE")
    assert lire(karim, premiere["conversation_id"])[1]["confirmation_etat"] == "remplacee"


def test_la_conversation_d_un_collegue_est_introuvable(karim, connecter, ia):
    premiere = dire(karim, CONGE).json()
    conversation = premiere["conversation_id"]
    nadia = connecter("nadia")
    assert nadia.get("/api/conversations").json()["conversations"] == []
    verifier_erreur(nadia.get(f"/api/conversations/{conversation}"), 404, "INTROUVABLE")
    verifier_erreur(dire(nadia, "Bonjour", conversation), 404, "INTROUVABLE")
    clic = cliquer(nadia, conversation, premiere["message"]["confirmation"]["id"], True)
    verifier_erreur(clic, 404, "INTROUVABLE")


def test_une_panne_de_l_ia_est_expliquee_et_rien_n_est_enregistre(karim, base):
    message = verifier_erreur(dire(karim, "Bonjour"), 503, "IA_INDISPONIBLE")
    assert "assistant" in message
    assert karim.get("/api/conversations").json()["conversations"] == []
    # Le reste de l'application continue.
    assert karim.get("/api/dossier").status_code == 200


def test_les_erreurs_du_service_ia_sont_transmises(karim, ia):
    ia.PANNE.append((503, "MODELE_INDISPONIBLE", "Vérifiez qu'Ollama est lancé."))
    assert verifier_erreur(dire(karim, "Bonjour"), 503, "MODELE_INDISPONIBLE") == "Vérifiez qu'Ollama est lancé."


def test_un_message_vide_ou_trop_long_est_refuse(karim, ia):
    verifier_erreur(dire(karim, "   "), 422, "REQUETE_INVALIDE")
    verifier_erreur(dire(karim, "a" * 2001), 422, "REQUETE_INVALIDE")


def test_l_activite_montre_seulement_ses_propres_appels_apres_un_numero(karim, base):
    with base.ecrire() as session:
        for employe, outil in ((KARIM, "calculer_conges"), (NADIA, "rechercher_formations"), (KARIM, "x")):
            session.add(
                AppelMCP(
                    employe_id=employe, outil=outil, detail=None, succes=True, duree_ms=4, appele_le=datetime.now()
                )
            )
    appels = karim.get("/api/assistant/activite").json()["appels"]
    assert [appel["outil"] for appel in appels] == ["calculer_conges", "x"]
    suite = karim.get("/api/assistant/activite", params={"apres": appels[0]["id"]}).json()["appels"]
    assert [appel["outil"] for appel in suite] == ["x"]


# --- Contrôle par le RH ---


def test_le_journal_montre_qui_a_utilise_quel_outil(karim, hind, ia):
    dire(karim, CONGE)
    journal = hind.get("/api/journal").json()
    assert journal["total"] == 2
    assert [ligne["outil"] for ligne in journal["entrees"]] == ["verifier_demande_rh", "consulter_dossier_employe"]
    assert journal["entrees"][0]["employe"] == {"id": KARIM, "nom": "Karim Alaoui", "service": "Projets"}
    assert journal["entrees"][0]["parametres"] == ia.DEMANDE
    filtre = hind.get("/api/journal", params={"outil": "verifier_demande_rh", "succes": True}).json()
    assert filtre["total"] == 1
    assert hind.get("/api/journal", params={"succes": False}).json()["total"] == 0


def test_le_journal_est_decoupe_en_pages(karim, hind, base):
    with base.ecrire() as session:
        maintenant = datetime.now()
        session.add(Conversation(id="c", employe_id=KARIM, titre="t", creee_le=maintenant, modifiee_le=maintenant))
        session.flush()
        for numero in range(25):
            session.add(
                JournalAgent(
                    employe_id=KARIM,
                    conversation_id="c",
                    outil=f"o{numero}",
                    parametres={},
                    resultat={},
                    succes=True,
                    cree_le=maintenant,
                )
            )
    pages = [hind.get("/api/journal", params={"page": page}).json() for page in (1, 2)]
    assert [len(page["entrees"]) for page in pages] == [20, 5]
    assert pages[0]["entrees"][0]["outil"] == "o24"
    assert pages[1]["total"] == 25


def test_les_statistiques(karim, hind, ia, base):
    vides = hind.get("/api/journal/statistiques").json()
    assert (vides["appels"], vides["taux_succes"], vides["duree_mediane_ms"]) == (0, None, None)

    conversation = dire(karim, "Bonjour").json()["conversation_id"]
    with base.ecrire() as session:
        session.query(Message).filter_by(auteur="assistant").update({"duree_ms": 3000})
        commun = {"employe_id": KARIM, "conversation_id": conversation, "parametres": {}, "succes": False}
        erreur = {"ok": False, "erreur": {"code": "SOLDE_INSUFFISANT", "message": "…"}}
        anomalie = {"ok": True, "donnees": {"anomalies": [{"code": "SOLDE_INSUFFISANT", "message": "…"}]}}
        for outil, resultat in (("creer_demande_rh", erreur), ("verifier_demande_rh", anomalie)):
            session.add(JournalAgent(outil=outil, resultat=resultat, cree_le=datetime.now(), **commun))
    chiffres = hind.get("/api/journal/statistiques").json()
    assert (chiffres["reponses"], chiffres["duree_mediane_ms"], chiffres["appels"]) == (1, 3000, 3)
    assert chiffres["taux_succes"] == pytest.approx(1 / 3, abs=0.01)
    assert {"outil": "creer_demande_rh", "appels": 1, "echecs": 1} in chiffres["par_outil"]
    assert chiffres["par_erreur"] == [{"code": "SOLDE_INSUFFISANT", "nombre": 2}]


# --- Documents et état ---

FICHE = {
    "titre": "Note parking",
    "type_document": "note",
    "categorie_personnel": "tous",
    "version": "1",
    "date_effet": "2026-01-01",
}


def importer(client, contenu: bytes = b"## 1. Parking", **champs):
    return client.post("/api/documents", data={**FICHE, **champs}, files={"fichier": ("note.txt", contenu)})


def test_importer_un_document_garde_qui_l_a_ajoute(hind, ia):
    reponse = importer(hind).json()
    assert (reponse["document"]["importe_par"], reponse["documents"], reponse["fragments"]) == ("Hind Tazi", 2, 99)
    documents = {ligne["titre"]: ligne for ligne in hind.get("/api/documents").json()["documents"]}
    assert documents["Note parking"]["importe_par"] == "Hind Tazi"
    assert documents["Politique de congés"]["importe_par"] is None


def test_remplacer_une_politique_demande_une_confirmation(hind, ia):
    nouvelle = {"titre": "Politique de congés", "version": "3"}
    verifier_erreur(importer(hind, **nouvelle), 409, "DOCUMENT_EXISTANT")
    assert importer(hind, **nouvelle, remplacer="true").status_code == 200
    versions = [
        (ligne["version"], ligne["en_vigueur"])
        for ligne in hind.get("/api/documents").json()["documents"]
        if ligne["code"] == "POL-CONGES"
    ]
    assert versions == [(2, False), (3, True)]


def test_un_document_refuse_garde_le_message_du_service_ia(hind, ia):
    assert verifier_erreur(importer(hind, b""), 422, "DOCUMENT_INVALIDE") == "Le fichier est vide."


def test_reindexer(hind, ia):
    assert hind.post("/api/documents/reindexer").json() == {"documents": 1, "fragments": 99}


def test_l_etat_des_services(hind, ia):
    etat = hind.get("/api/sante").json()
    assert etat["service_ia"] == {"disponible": True}
    assert etat["modele"]["nom"] == "faux-modele"
    assert etat["mcp"]["outils"] == ["creer_demande_rh"]


def test_l_etat_reste_lisible_quand_l_ia_est_arretee(hind):
    assert hind.get("/api/sante").json() == {
        "service_ia": {"disponible": False},
        "modele": None,
        "index": None,
        "mcp": None,
    }

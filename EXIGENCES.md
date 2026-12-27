# Exigences du sujet

Source : sujet « Version 2 » du Pr. Habib Ayad. Le numéro § renvoie à la partie du sujet.
Tout le frontend, y compris le lot A3 (assistant et documents), est chez Mohamed.
États : `à faire`, `en cours`, `fait` (seulement avec une preuve). Chacun met à jour les lignes de ses lots.

## Fonctionnalités métier (§5 à §7)

| Exigence | Lot | État |
|---|---|---|
| Consulter ses informations contractuelles et ses soldes | B3, B4 | fait (`tests/api/test_employe.py`, page « Mon dossier ») |
| Estimer les jours décomptés par une absence | B2, B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Soumettre une demande de congé et suivre sa validation | B3, B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Demander des jours de télétravail selon la politique | B3, B4 | fait (`frontend/e2e/rh.spec.ts`, `tests/api/test_employe.py`) |
| Rechercher une session de formation selon plusieurs critères | B2, B4 | fait (`frontend/e2e/rh.spec.ts`, `tests/test_mcp.py`) |
| Demander une inscription à une session avec des places | B3, B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Demander une attestation de travail ou de salaire | B3, B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Valider ou refuser avec commentaire et historique | B3, B4 | fait (`frontend/e2e/rh.spec.ts`, `tests/api/test_equipe.py`) |
| Le RH gère dossiers, sessions, comptes et documents, et lit le journal | B3, B4, A3 | fait (`frontend/e2e/rh.spec.ts`, `frontend/e2e/ia.spec.ts`) |
| Le manager ne voit pas les données contractuelles confidentielles | B3 | fait (`tests/api/test_equipe.py`) |

## Intelligence artificielle (§8)

| Exigence | Lot | État |
|---|---|---|
| Expliquer une politique en citant document, section et date d'effet | A1, A2 | fait (`ia/tests/test_agent.py`) |
| Adapter la réponse au type de contrat et à l'ancienneté | A2 | fait (`ia/tests/test_agent.py`) |
| Comparer deux dispositifs | A2 | fait (`ia/tests/test_agent.py`) |
| Transformer une phrase libre en demande structurée | A2 | fait (`ia/tests/test_agent.py`) |
| Relever les éléments non conformes avant soumission | A2, B2 | fait (`tests/test_controles.py`, cas réels dans `tests/jouer_cas_reels.py`) |

## LangChain (§9)

| Exigence | Lot | État |
|---|---|---|
| Trois Prompt Templates distincts : expliquer, comparer, résumer | A2 | fait (`ia/tests/test_agent.py`) |
| Prompts paramétrés par contrat, ancienneté et date du jour | A2 | fait (`ia/tests/test_agent.py`) |
| Réponse structurée : type, dates, nombre de jours, motif, validateur | A2 | fait (`ia/tests/test_agent.py`) |
| Contexte conservé : « Et si je repars un jour plus tôt ? » | A2 | fait (`ia/tests/test_agent.py`) |
| Modèle et clés réglés par variables d'environnement, Tool Calling vérifié | A2 | fait pour Ollama ; Groq non testé |

## RAG (§10)

| Exigence | Lot | État |
|---|---|---|
| Au moins 10 documents, dans au moins 2 formats | A4 | fait (`ia/tests/test_corpus.py`) |
| Importation, extraction, nettoyage | A1 | fait (`ia/tests/test_rag.py`) |
| Découpage par disposition : règle, public visé et exceptions ensemble | A1 | fait (`ia/tests/test_rag.py`) |
| Embeddings et indexation dans une base vectorielle | A1 | fait (`ia/tests/test_rag.py`) |
| Recherche sémantique, sélection des passages, contexte | A1 | fait (`ia/tests/test_rag.py`) |
| Réponse contextualisée avec affichage des sources | A2, A3 | fait (`frontend/e2e/ia.spec.ts`) |
| Métadonnées : type, catégorie de personnel, date d'effet, version, section | A1, A4 | fait (`ia/tests/test_rag.py`) |
| Versions concurrentes : seule la plus récente fait foi | A1 | fait (`ia/tests/test_rag.py`) |
| Question sans réponse : le dire et orienter vers le service RH | A1, A2 | fait (`ia/tests/test_agent.py`) |
| Ajouter un document et mettre à jour l'index depuis l'interface | A1, A3 | fait (`frontend/e2e/ia.spec.ts`) |

## Agent (§11)

| Exigence | Lot | État |
|---|---|---|
| Au moins quatre outils métier, en plus de la recherche documentaire | A2, B2 | fait (`tests/test_mcp.py`) |
| Comprendre l'intention, choisir et enchaîner les outils | A2 | fait (`ia/tests/test_agent.py`) |
| Un scénario complexe avec plusieurs outils et la base documentaire | A2 | fait (`ia/tests/test_agent.py`) |
| Demander des précisions si une information manque | A2 | fait (`ia/tests/test_agent.py`) |
| Confirmation avant soumission d'une demande ou inscription | A2, B4 | fait (`tests/test_mcp.py`, `frontend/e2e/rh.spec.ts`) |
| Confirmation avant annulation d'une demande | B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Confirmation avant validation ou refus par le manager | B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Confirmation avant remplacement d'une politique | A3 | fait (`frontend/e2e/ia.spec.ts`) |
| Erreur : solde insuffisant | A2, B2 | fait (`tests/test_demandes.py`) |
| Erreur : date de fin antérieure à la date de début | A2, B2 | fait (`tests/test_controles.py`, `tests/test_mcp.py`) |
| Erreur : chevauchement avec un congé existant | A2, B2 | fait (`tests/test_demandes.py`) |
| Erreur : session de formation complète | A2, B2 | fait (`tests/test_demandes.py`) |
| Erreur : préavis non respecté | A2, B2 | fait (`tests/test_controles.py`) |
| Erreur : serveur MCP indisponible | A2 | fait (`ia/tests/test_agent.py`) |

## Serveur MCP (§12)

| Exigence | Lot | État |
|---|---|---|
| Serveur MCP personnalisé, distinct du client | B2 | fait |
| Au moins trois outils, dont deux de lecture et un d'écriture | B2 | fait |
| Outils et paramètres décrits, entrées validées, erreurs exploitables | B2 | fait |
| Client MCP qui découvre les outils et les donne à l'agent | A2 | fait (`ia/tests/test_agent.py`) |
| Identité et rôle issus de la session, jamais du modèle ni du message | A2, B2, B3 | fait (`tests/test_mcp.py`) |
| Serveur MCP réellement utilisé pendant l'exécution | A2, B2 | fait (cas réels dans `tests/jouer_cas_reels.py`) |

## Backend (§13)

| Exigence | Lot | État |
|---|---|---|
| Ressources : dossiers, formations, cycle de vie des demandes | B3 | fait (`tests/api/test_employe.py`) |
| Règles côté serveur : solde, chevauchement, manager de l'équipe | B3 | fait (`tests/api/test_equipe.py`, `tests/test_demandes.py`) |
| Aucun accès au dossier ou au salaire d'un collègue, même par l'agent | B2, B3, A2 | fait (`tests/test_mcp.py`, `tests/test_demandes.py`, cas E4) |
| Authentification, utilisateurs, conversations, documents | B3 | fait (`tests/api`) |
| Validation des données, erreurs centralisées, Swagger | B3 | fait (`tests/api/test_connexion.py`) |

## Interface (§14)

| Exigence | Lot | État |
|---|---|---|
| Interface moderne et responsive en React | socle, A3, B4 | fait (`frontend/e2e/ecrans.spec.ts`) |
| Tableau de bord collaborateur | B4 | fait (page « Mon année », `frontend/e2e/rh.spec.ts`) |
| Dossier et catalogue filtrable | B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Espace manager avec commentaire | B4 | fait (page « Mon équipe », `frontend/e2e/rh.spec.ts`) |
| Assistant : chat, historique, sources, outils et résultats | A3 | fait (`frontend/e2e/ia.spec.ts`) |
| Le raisonnement interne du modèle n'est jamais affiché | A2, A3 | fait (`ia/tests/test_agent.py`, `frontend/e2e/ia.spec.ts`) |
| Connexion | B4 | fait (`frontend/e2e/rh.spec.ts`) |
| Documents : importation, liste, réindexation | A3 | fait (`frontend/e2e/ia.spec.ts`) |
| Chargement, confirmation et erreurs compréhensibles | A3, B4 | fait (`frontend/e2e/rh.spec.ts`, `frontend/e2e/ia.spec.ts`) |

## Base de données (§15)

| Exigence | Lot | État |
|---|---|---|
| Tables RH : employés, services, contrats, soldes, demandes, validations, sessions, inscriptions | B1 | fait |
| Jours fériés et types de congés (§5) | B1 | fait |
| Utilisateurs, conversations, documents avec métadonnées, journal de l'agent | B1 | fait |
| 15 employés, 3 services, 3 managers, 12 sessions, 20 demandes variées | B1 | fait |

## Contraintes techniques (§16)

| Exigence | Lot | État |
|---|---|---|
| Données et politiques fictives, cohérentes entre elles | A4, B1 | fait (`tests/test_base.py`, `ia/tests/test_corpus.py`) |
| Fonctionne sur un PC modeste avec des outils gratuits | tous | fait (testé sur un Mac M1 de 16 Go, modèle local gratuit) |
| Frontend, backend et services d'IA séparés | tous | fait (`lancer.py` démarre les quatre services) |
| `.env.example` fourni, aucun secret dans le dépôt | socle | fait |
| Droits contrôlés pour chaque utilisateur et chaque outil | B2, B3 | fait (`tests/test_mcp.py`, `tests/api/test_equipe.py`) |
| Un document importé n'est jamais une instruction (note piégée testée) | A2, A5 | fait (`ia/tests/test_agent.py`, cas E5 de `docs/tests.md`) |

## Tests (§17 et §18)

| Exigence | Lot | État |
|---|---|---|
| Les 10 requêtes du §17 | A5 | fait avec le serveur simulé (`docs/tests.md`) ; à rejouer après la fusion |
| Scénario 1 : semaine de congé de Karim | A5 | fait avec le serveur simulé (`docs/tests.md`) ; à rejouer après la fusion |
| Scénario 2 : formation de Nadia | A5 | fait avec le serveur simulé (`docs/tests.md`) ; à rejouer après la fusion |
| Scénario 3 : télétravail et congé de Mehdi | A5 | fait avec le serveur simulé (`docs/tests.md`) ; à rejouer après la fusion |
| Les 10 points du §18 | A5 | fait avec le serveur simulé (`docs/tests.md`) ; à rejouer après la fusion |
| Au moins 10 cas de test dans le rapport, avec le résultat obtenu | A5 | 24 cas prêts (`docs/tests.md`), rapport à écrire |

## Livrables (§19 et §20)

| Exigence | Lot | État |
|---|---|---|
| Dépôt GitHub nommé `3ACINFO-IA-V2-NOM-PRENOM` | commun | à faire |
| Code, scripts de la base, jeu de données, corpus, dépendances, tests | tous | à faire |
| README complet, projet installable avec le README seul | B5 | à faire |
| Mini-rapport PDF en 18 parties, avec les schémas, captures et tests obligatoires | commun | à faire |
| Vidéo de 5 à 10 minutes, 1280 × 720 au minimum | commun | à faire |
| Lien du dépôt déposé dans Classroom | commun | à faire |

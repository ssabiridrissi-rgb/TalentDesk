![TalentDesk : l'assistant RH qui cherche la règle, cite sa source et demande votre accord](docs/images/banniere.svg)

![Python 3.12](https://img.shields.io/badge/Python-3.12-1d55a8)
![LangGraph](https://img.shields.io/badge/Agent-LangGraph-1d55a8)
![Qwen3.5 9B](https://img.shields.io/badge/Mod%C3%A8le-Qwen3.5%209B%20local-1f6b45)
![ChromaDB](https://img.shields.io/badge/Index-ChromaDB-1d55a8)
![MCP](https://img.shields.io/badge/Outils-MCP-8a5a00)
![React](https://img.shields.io/badge/Interface-React%2019-8a5a00)
![Tests](https://img.shields.io/badge/Tests%20automatiques-484%20%2F%20484-1f6b45)
![Cas](https://img.shields.io/badge/Cas%20avec%20le%20vrai%20mod%C3%A8le-34%20%2F%2036%2C%20puis%202%20corrig%C3%A9s-1f6b45)

# TalentDesk

> « Je veux être en congé du 5 au 9 avril. Est-ce possible ? Si oui, fais la demande. »

Pour répondre à cette phrase, il faut lire une politique RH, connaître un solde, compter des jours ouvrés, vérifier un préavis et remplir une demande. **TalentDesk fait ces étapes, montre sa source et attend le « oui » de l'employé.**

| | |
|---|---|
| **Projet** | Fin de module « Applications avancées de l'Intelligence Artificielle », sujet version 2 |
| **Formation** | 3ACINFO, Université Mundiapolis, Pr. Habib Ayad |
| **Binôme** | Saad Sabir Idrissi (partie IA) et Mohamed (base, serveur MCP, backend, interface) |
| **État** | Application complète : interface, backend, serveur MCP et assistant |

Toutes les données et toutes les politiques sont fictives.

## Démarrage rapide

Avec Python 3.12, uv, Node.js 22 et Ollama installés :

```bash
ollama pull qwen3.5:9b
uv run python lancer.py
```

Ouvrir http://localhost:5173, puis se connecter avec `karim@talentdesk.test` et `TalentDesk2026`. Les détails sont dans [Installation](#12-installation).

## Sommaire

| Comprendre | Voir en détail | Utiliser |
|---|---|---|
| [1. Le problème](#1-le-problème) | [6. Le corpus](#6-le-corpus) | [12. Installation](#12-installation) |
| [2. Un exemple réel](#2-un-exemple-réel) | [7. Le RAG](#7-le-rag) | [13. Lancement](#13-lancement) |
| [3. Les écrans](#3-les-écrans) | [8. L'agent](#8-lagent) | [14. Tests](#14-lancer-les-tests) |
| [4. Technologies](#4-technologies) | [9. Sécurité](#9-sécurité) | [15. Code](#15-organisation-du-code) |
| [5. Architecture](#5-architecture) | [10. Résultats](#10-résultats) | [16. Limites](#16-limites) |
| | [11. Difficultés](#11-difficultés-rencontrées) | |

## 1. Le problème

Un employé qui a une question RH doit trouver le bon document, vérifier qu'il est à jour, puis l'appliquer à son cas. Un chatbot ordinaire peut inventer une règle, et il ne connaît pas le dossier de l'employé.

| Besoin | Réponse de TalentDesk |
|---|---|
| Une règle exacte | Le **RAG** cherche dans les documents et cite la section |
| Une réponse adaptée à l'employé | Les **outils MCP** lisent son dossier et calculent |
| Une action, pas seulement un texte | L'**agent** choisit les outils et prépare la demande |
| Garder le contrôle | Une **pause** attend le « oui » avant toute création |

## 2. Un exemple réel

![Karim demande une semaine de congé, voit le récapitulatif avec la source, puis confirme](docs/images/conversation.svg)

### Ce que l'assistant sait faire

| Demande de l'employé | Ce que fait l'assistant |
|---|---|
| « Quel préavis pour une semaine de congé ? » | Cherche la règle et cite le document, la section et la date d'effet |
| « Combien de jours me reste-t-il ? » | Lit le solde dans le dossier |
| « Congé exceptionnel ou sans solde ? » | Compare les deux dispositifs |
| « Trouve une formation Python à distance » | Cherche dans le catalogue |
| « Demande une attestation de travail » | Prépare la demande, puis attend le « oui » |
| « Et si je pars un jour plus tôt ? » | Reprend la demande précédente et recalcule |
| « Quelle sera l'augmentation l'an prochain ? » | Dit qu'il ne trouve pas et oriente vers le service RH |

## 3. Les écrans

![Mon année : un carreau par jour, et une barre pour écrire sa demande](docs/images/ecrans/annee.webp)

**Un jour, un carreau de zellige.** La couleur dit la nature du jour : vert pour un congé, miel pour le télétravail, bleu pour une formation. Un carreau en terre crue attend une décision. Il est émaillé quand la demande est validée.

| | |
|---|---|
| ![Mon équipe : les demandes à décider et le calendrier](docs/images/ecrans/equipe.webp) | ![Le catalogue des formations](docs/images/ecrans/formations.webp) |
| **Manager** : décider en voyant qui est déjà absent | **Employé** : chercher et demander une formation |
| ![Les documents lus par l'assistant](docs/images/ecrans/documents.webp) | ![La page de connexion](docs/images/ecrans/connexion.webp) |
| **RH** : ajouter ou remplacer un document de l'assistant | **Connexion** : chaque rôle voit seulement ses pages |

| Rôle | Ce que la personne peut faire |
|---|---|
| Employé | Poser un congé ou un télétravail sur le mur, demander une formation ou une attestation, annuler, parler à l'assistant |
| Manager | La même chose, plus valider ou refuser les demandes de son équipe |
| RH | Gérer les dossiers, les sessions, les documents, les attestations, et contrôler l'assistant |

L'interface marche aussi sur téléphone et au clavier.

### Ce qui va plus loin que le sujet

- **Suivi en direct** : pendant l'attente, l'écran montre les outils que l'agent vient d'utiliser.
- **Simulateur** : le solde et les problèmes s'affichent avant d'envoyer une demande.
- **Calendrier d'équipe** : le manager voit combien de personnes restent avant de décider.
- **Attestation PDF** avec un QR code, que n'importe qui peut vérifier sans compte.
- **Contrôle de l'IA** : le RH voit les temps de réponse, les outils utilisés et les échecs.

## 4. Technologies

![Technologies utilisées, de l'interface aux outils de qualité](docs/images/technologies.svg)

Tout est gratuit et tourne sur un PC portable. Les versions exactes sont dans [uv.lock](uv.lock), [ia/uv.lock](ia/uv.lock) et [frontend/package-lock.json](frontend/package-lock.json).

| Technologie | Rôle dans le projet | Pourquoi ce choix |
|---|---|---|
| **Python 3.12** | Langage des trois services | Les outils d'IA utilisés existent tous en Python |
| **LangGraph** | Étapes de l'agent | Une vraie pause, qui survit à un redémarrage |
| **LangChain** | Prompts, outils, documents | Relie le modèle, l'index et le serveur MCP |
| **Qwen3.5 9B** | Modèle de langage | Comprend le français et sait appeler des outils |
| **Ollama** | Fait tourner le modèle | Les données de l'employé restent sur le PC |
| **multilingual-e5-small** | Embeddings | Comprend le français et reste léger |
| **ONNX Runtime** | Exécute E5 | Pas besoin de PyTorch ni de carte graphique |
| **ChromaDB** | Index des documents | Enregistré sur le disque, avec des filtres |
| **MCP et FastMCP** | Outils métier | L'agent découvre les outils du serveur |
| **FastAPI et Pydantic** | Routes du backend et du service IA | Chaque donnée reçue est contrôlée |
| **PyJWT** | Jeton de connexion | L'identité est signée |
| **pypdf et python-docx** | Lecture des PDF et Word | Simples, sans autre logiciel |
| **pytest et Ruff** | Tests et style du code | Trouvent les erreurs avant chaque commit |
| **SQLite et SQLAlchemy** | Base de données | Un seul fichier, rien à installer |
| **React, TypeScript, Vite** | Interface | React est demandé par le sujet |
| **Playwright** | Tests de l'interface | Clique dans un vrai navigateur |

## 5. Architecture

![Architecture : l'interface appelle le backend, qui appelle le service IA, qui utilise le modèle, l'index et le serveur MCP](docs/images/architecture.svg)

- L'interface n'appelle que le backend.
- Le service IA ne lit jamais la base : il passe par le serveur MCP.
- Le backend et le serveur MCP utilisent les mêmes règles (`regles_rh/`). Une demande faite à la main et une demande faite par l'assistant sont donc contrôlées de la même façon.
- Avec Ollama, le modèle tourne sur le PC et les questions ne sont pas envoyées sur Internet.

<details>
<summary><b>Voir les outils MCP et les routes du service IA</b></summary>

<br>

| Outil MCP | Ce qu'il fait |
|---|---|
| `consulter_dossier_employe` | Lit le contrat, les soldes, les demandes ou les formations |
| `rechercher_formations` | Cherche une session par sujet, dates, durée et modalité |
| `calculer_conges` | Compte les jours et le solde restant |
| `verifier_demande_rh` | Contrôle une demande sans la créer |
| `creer_demande_rh` | Crée la demande, seulement après le « oui » |

| Route | Rôle |
|---|---|
| `POST /ia/messages` | Envoyer une phrase à l'assistant |
| `POST /ia/confirmations` | Accepter ou refuser une demande |
| `GET /ia/documents` | Lister les documents |
| `POST /ia/documents` | Ajouter un document |
| `POST /ia/documents/reindexer` | Recréer l'index |
| `GET /ia/sante` | Voir l'état du modèle, de l'index et du serveur MCP |

Les formats complets sont dans [CONTRAT.md](CONTRAT.md). Les routes du backend sont dans [docs/API.md](docs/API.md).

</details>

## 6. Le corpus

![Douze documents en quatre familles, 99 fragments, et une ancienne version écartée](docs/images/corpus.svg)

Les documents sont en PDF, Word et texte. Les valeurs communes, comme les 15 jours de préavis, sont écrites une seule fois dans [corpus/regles.json](corpus/regles.json). Deux documents ne peuvent donc pas donner deux valeurs différentes pour ces règles.

## 7. Le RAG

![Les documents sont extraits, nettoyés, découpés et indexés ; chaque question retrouve ensuite les bons passages](docs/images/rag.svg)

Le découpage suit les règles, et non un nombre fixe de caractères. Une règle n'est donc pas séparée de son exception :

![Un fragment contient la règle, le public visé, l'exception et les métadonnées](docs/images/fragment.svg)

| Réglage | Valeur | Raison |
|---|---|---|
| Taille d'un fragment | 1 section, 800 caractères par partie au maximum | E5 lit au plus 512 morceaux de mots |
| Vecteur | 384 nombres | Taille donnée par E5-small |
| Passages cherchés | 7 | Meilleur résultat de nos mesures |
| Score minimum | 0,80 | Écarte les passages sans rapport |
| Écart avec le meilleur | 0,02 | Le modèle lit environ 4 passages et répond plus vite |

### Qualité de la recherche

![Bonne section trouvée 69 fois avec un passage et 93 fois sur 94 avec sept passages](docs/images/recherche.svg)

Pour répondre plus vite, l'agent ne garde que les passages proches du meilleur. Il garde alors la bonne section dans 91 questions sur 94.

## 8. L'agent

![Le modèle choisit un outil, le code contrôle, puis l'employé confirme ou refuse](docs/images/agent.svg)

Le modèle peut se tromper. Le code vérifie donc ses choix :

- Il corrige l'année, replace les jours nommés (« mardi et mercredi ») et complète une information que l'employé a déjà écrite.
- Il compare lui-même l'ancienneté avec la règle, et donne le résultat au modèle.
- Il bloque une réponse donnée sans recherche, puis lance la vérification.
- Il écrit lui-même le récapitulatif, avec les nombres calculés par le serveur.

### Une demande, étape par étape

![Karim, l'agent, le modèle, le RAG et le serveur MCP échangent jusqu'à la création de la demande](docs/images/parcours.svg)

## 9. Sécurité

![Quatre barrières : identité, documents, contrôle et accord](docs/images/securite.svg)

La recherche filtre aussi les documents selon le rôle : un employé ne reçoit jamais un passage du guide du manager.

## 10. Résultats

Mesurés le 27/12/2026 sur un Mac M1 avec 16 Go de mémoire, avec le vrai modèle, le vrai serveur MCP et la vraie base.

| Test | Résultat |
|---|---|
| Tests automatiques du code Python | **465 sur 465** |
| Tests de l'interface dans un navigateur | **19 sur 19** |
| 10 requêtes du sujet (§17) | **9 sur 10** |
| 3 scénarios du sujet (§17) | **3 sur 3** |
| Autres points du §18 | **4 sur 5** |
| Erreurs et sécurité | **6 sur 6** |
| 12 phrases nouvelles, ajoutées pour trouver d'autres défauts | **12 sur 12** |

Les deux cas ratés (R10 et P9) ont été corrigés, puis rejoués avec succès. Toutes les réponses obtenues sont dans [docs/tests_application.md](docs/tests_application.md).

**Temps de réponse sur ce Mac :** 31 secondes en médiane, 85 secondes au maximum.

Le schéma suivant vient d'un autre ordinateur, un PC portable sans carte graphique, mesuré le 26/12/2026 avec le serveur MCP simulé :

![Temps de réponse : 69 secondes en médiane pour une question sur un document, 0,7 seconde pour un oui ou un non](docs/images/temps.svg)

Le « oui » et le « non » sont rapides, car ils n'utilisent pas le modèle.

## 11. Difficultés rencontrées

Au premier essai avec le vrai modèle, 8 cas sur 24 échouaient. Des phrases nouvelles ont ensuite montré d'autres erreurs. Elles ont guidé les contrôles ajoutés dans le code.

| Ce qui n'allait pas | Ce qui a été fait |
|---|---|
| Le modèle inventait un préavis de « 24 heures » | Une réponse affirmée sans outil est bloquée, puis vérifiée |
| Il annonçait « je prépare votre demande » sans rien faire | Le code le relance une fois |
| Il oubliait une partie de la demande de départ | Le code lui rappelle la première phrase |
| Une nouvelle question demandait 64 secondes de lecture | La consigne est lue au démarrage : environ 2 secondes ensuite |
| « Mardi et mercredi » devenait mercredi et jeudi | Le code replace les jours nommés |
| Le modèle jugeait 62 mois inférieurs à 12 | Le code compare l'ancienneté |
| ChromaDB perdait parfois un passage après une mise à jour | L'index est recréé à neuf : aucune perte en 90 essais |

## 12. Installation

**Il faut** 16 Go de mémoire, 10 Go libres sur le disque, et :

| Programme | Pour |
|---|---|
| [Python 3.12](https://www.python.org/downloads/) et [uv](https://docs.astral.sh/uv/) | les trois services |
| [Node.js 22](https://nodejs.org) | l'interface |
| [Ollama](https://ollama.com) | le modèle de langage |

Les mêmes commandes marchent sur Windows, Mac et Linux, à la racine du projet :

```bash
ollama pull qwen3.5:9b
uv run python lancer.py
```

Au premier lancement, `lancer.py` installe les dépendances, crée le fichier `.env` avec une clé au hasard, crée la base et l'index des documents, puis démarre tout. Une connexion Internet est nécessaire cette fois-là.

| Variable du fichier `.env` | Rôle |
|---|---|
| `LLM_MODELE` | Modèle utilisé par Ollama |
| `SECRET_JWT` | Signe les jetons. La même valeur pour le backend, le service IA et le serveur MCP |
| `BASE_CHEMIN` | Fichier de la base |
| `CHROMA_DOSSIER` | Dossier de l'index |

## 13. Lancement

```bash
uv run python lancer.py
```

Quand « TalentDesk est prêt » s'affiche, ouvrir http://localhost:5173. **Ctrl+C** arrête tout.

| Compte | Rôle | Pour montrer |
|---|---|---|
| `karim@talentdesk.test` | employé | une semaine de congé, solde de 12 jours |
| `nadia@talentdesk.test` | employée | une formation à distance |
| `mehdi@talentdesk.test` | employé | trop récent pour le télétravail |
| `omar@talentdesk.test` | employé en CDD | pas de congé sans solde |
| `manager@talentdesk.test` | manager (Salma) | les demandes de son équipe |
| `rh@talentdesk.test` | RH (Hind) | les dossiers, les documents, le contrôle de l'IA |

Le mot de passe est `TalentDesk2026` pour tous. Ces comptes sont fictifs.

Pour une démonstration, fermer les autres applications et repartir de données neuves. Cette option **efface la base** et la recrée, avec des dates à venir :

```bash
uv run python lancer.py --demo
```

| Adresse | Contenu |
|---|---|
| http://localhost:5173 | L'application |
| http://localhost:8000/docs | Les routes du backend (Swagger) |
| http://localhost:8001/ia/sante | L'état du modèle, de l'index et du serveur MCP |
| `donnees/journaux/` | Le journal de chaque service |

Sans Ollama, tout fonctionne sauf l'assistant.

## 14. Lancer les tests

```bash
uv run pytest
uv run --directory ia python -m pytest
npm --prefix frontend run tester
uv run --directory ia python ../tests/jouer_cas_reels.py
uv run --directory ia python ../tests/jouer_cas_reels.py S1
```

| Commande | Ce qu'elle teste |
|---|---|
| 1 | La base, les règles, le serveur MCP et le backend |
| 2 | Le RAG, l'agent et le service IA |
| 3 | L'interface dans un vrai navigateur. La première fois : `npx playwright install chromium` dans `frontend` |
| 4 | Les 36 cas avec le vrai modèle, en 20 à 30 minutes |
| 5 | Un seul cas |

Arrêter l'application avant les commandes 4 et 5 : elles lancent elles-mêmes les services, avec une base temporaire.

## 15. Organisation du code

```text
lancer.py            démarre toute l'application
corpus/              12 documents RH, règles communes et script de création
base/                tables, données fictives, mots de passe
regles_rh/           calculs et contrôles, partagés par le backend et le serveur MCP
mcp_server/          serveur MCP, port 8002
backend/             routes de l'application, port 8000
frontend/            interface React, port 5173
ia/
  rag/               extraction, nettoyage, découpage, index, recherche
  agent/             graphe, prompts, outils, client MCP, calendrier
  api/               service IA, port 8001
  simulation/        serveur MCP simulé, pour tester l'agent seul
  tests/             tests du RAG et de l'agent
tests/               tests de la base, des règles, du MCP et du backend
tests_integration/   24 cas du sujet, joués avec le vrai modèle
docs/                explications, résultats et images
```

| Document | Contenu |
|---|---|
| [docs/PARTIE_IA.md](docs/PARTIE_IA.md) | Le corpus, le RAG et l'agent expliqués |
| [docs/BASE_ET_REGLES.md](docs/BASE_ET_REGLES.md) | La base de données et les règles RH |
| [docs/SERVEUR_MCP.md](docs/SERVEUR_MCP.md) | Les cinq outils et leurs protections |
| [docs/BACKEND.md](docs/BACKEND.md) et [docs/API.md](docs/API.md) | Les droits, les routes et leurs formats |
| [frontend/README.md](frontend/README.md) | L'interface et ses choix |
| [docs/tests_application.md](docs/tests_application.md) | Les 36 cas et les réponses de l'application complète |
| [docs/tests.md](docs/tests.md) | Les 24 premiers cas, avec le serveur MCP simulé |
| [corpus/REGLES.md](corpus/REGLES.md) | Toutes les règles RH |
| [CONTRAT.md](CONTRAT.md) | Formats, routes et outils communs au binôme |
| [EXIGENCES.md](EXIGENCES.md) | Exigences du sujet et avancement |

## 16. Limites

- Des cas réussis ne garantissent pas toutes les phrases possibles : un modèle peut encore mal comprendre une phrase nouvelle.
- Sans carte graphique, les réponses sont lentes.
- Groq est prévu en secours, mais il n'a pas été testé.
- Le nombre d'essais de mot de passe n'est pas limité.
- Le QR code d'une attestation mène à `localhost` : il s'ouvre seulement sur le même PC.

![TalentDesk : l'assistant RH qui cherche la règle, cite sa source et demande votre accord](docs/images/banniere.svg)

![Python 3.12](https://img.shields.io/badge/Python-3.12-1d55a8)
![LangGraph](https://img.shields.io/badge/Agent-LangGraph-1d55a8)
![Qwen3.5 9B](https://img.shields.io/badge/Mod%C3%A8le-Qwen3.5%209B%20local-1f6b45)
![ChromaDB](https://img.shields.io/badge/Index-ChromaDB-1d55a8)
![MCP](https://img.shields.io/badge/Outils-MCP-8a5a00)
![Tests](https://img.shields.io/badge/Tests%20unitaires-213%20%2F%20213-1f6b45)
![Cas](https://img.shields.io/badge/Cas%20du%20sujet-24%20%2F%2024-1f6b45)

# TalentDesk

> « Je veux être en congé du 5 au 9 avril. Est-ce possible ? Si oui, fais la demande. »

Pour répondre à cette phrase, il faut lire une politique RH, connaître un solde, compter des jours ouvrés, vérifier un préavis et remplir une demande. **TalentDesk fait ces étapes, montre sa source et attend le « oui » de l'employé.**

| | |
|---|---|
| **Projet** | Fin de module « Applications avancées de l'Intelligence Artificielle », sujet version 2 |
| **Formation** | 3ACINFO, Université Mundiapolis, Pr. Habib Ayad |
| **Binôme** | Saad Sabir Idrissi (partie IA) et Mohamed (base, serveur MCP, backend, interface) |
| **État** | Partie IA terminée et testée avec un serveur MCP simulé. Le reste est à faire |

Toutes les données et toutes les politiques sont fictives.

## Sommaire

| Comprendre | Voir en détail | Utiliser |
|---|---|---|
| [1. Le problème](#1-le-problème) | [5. Le corpus](#5-le-corpus) | [11. Installation](#11-installation) |
| [2. Un exemple réel](#2-un-exemple-réel) | [6. Le RAG](#6-le-rag) | [12. Lancement](#12-lancement) |
| [3. Technologies](#3-technologies) | [7. L'agent](#7-lagent) | [13. Tests](#13-lancer-les-tests) |
| [4. Architecture](#4-architecture) | [8. Sécurité](#8-sécurité) | [14. Code](#14-organisation-du-code) |
| | [9. Résultats](#9-résultats) | [15. Limites](#15-limites) |
| | [10. Difficultés](#10-difficultés-rencontrées) | |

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

## 3. Technologies

![Technologies utilisées, de l'interface aux outils de qualité](docs/images/technologies.svg)

Tout est gratuit et tourne sur un PC portable. Les versions exactes sont dans [ia/uv.lock](https://github.com/ssabiridrissi-rgb/TalentDesk/blob/saad/ia/uv.lock).

| Technologie | Rôle dans le projet | Pourquoi ce choix |
|---|---|---|
| **Python 3.12** | Langage de la partie IA | Les outils d'IA utilisés existent tous en Python |
| **LangGraph** | Étapes de l'agent | Une vraie pause, qui survit à un redémarrage |
| **LangChain** | Prompts, outils, documents | Relie le modèle, l'index et le serveur MCP |
| **Qwen3.5 9B** | Modèle de langage | Comprend le français et sait appeler des outils |
| **Ollama** | Fait tourner le modèle | Les données de l'employé restent sur le PC |
| **multilingual-e5-small** | Embeddings | Comprend le français et reste léger |
| **ONNX Runtime** | Exécute E5 | Pas besoin de PyTorch ni de carte graphique |
| **ChromaDB** | Index des documents | Enregistré sur le disque, avec des filtres |
| **MCP et FastMCP** | Outils métier | L'agent découvre les outils du serveur |
| **FastAPI et Pydantic** | Routes du service | Chaque donnée reçue est contrôlée |
| **PyJWT** | Lecture du jeton | L'identité est signée |
| **pypdf et python-docx** | Lecture des PDF et Word | Simples, sans autre logiciel |
| **pytest et Ruff** | Tests et style du code | Trouvent les erreurs avant chaque commit |
| **React, TypeScript, Vite** | Interface (à faire) | React est demandé par le sujet |

## 4. Architecture

![Architecture : l'interface appelle le backend, qui appelle le service IA, qui utilise le modèle, l'index et le serveur MCP](docs/images/architecture.svg)

- L'interface n'appelle que le backend.
- Le service IA ne lit jamais la base : il passe par le serveur MCP.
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

Les formats complets sont dans [CONTRAT.md](CONTRAT.md).

</details>

## 5. Le corpus

![Douze documents en quatre familles, 99 fragments, et une ancienne version écartée](docs/images/corpus.svg)

Les documents sont en PDF, Word et texte. Les valeurs communes, comme les 15 jours de préavis, sont écrites une seule fois dans [corpus/regles.json](https://github.com/ssabiridrissi-rgb/TalentDesk/blob/saad/corpus/regles.json). Deux documents ne peuvent donc pas donner deux valeurs différentes pour ces règles.

## 6. Le RAG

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

## 7. L'agent

![Le modèle choisit un outil, le code contrôle, puis l'employé confirme ou refuse](docs/images/agent.svg)

Le modèle peut se tromper. Le code vérifie donc ses choix :

- Il corrige l'année et complète une information que l'employé a déjà écrite.
- Il bloque une réponse donnée sans recherche, puis lance la vérification.
- Il écrit lui-même le récapitulatif, avec les nombres calculés par le serveur.

### Une demande, étape par étape

![Karim, l'agent, le modèle, le RAG et le serveur MCP échangent jusqu'à la création de la demande](docs/images/parcours.svg)

## 8. Sécurité

![Quatre barrières : identité, documents, contrôle et accord](docs/images/securite.svg)

La recherche filtre aussi les documents selon le rôle : un employé ne reçoit jamais un passage du guide du manager.

## 9. Résultats

Mesurés le 26/12/2026, sur un PC portable avec 16 Go de mémoire et sans carte graphique.

| Test | Résultat |
|---|---|
| Tests unitaires | **213 sur 213** |
| 10 requêtes du sujet (§17) | **10 sur 10** |
| 3 scénarios du sujet (§17) | **3 sur 3** |
| Autres points du §18 | **5 sur 5** |
| Erreurs et sécurité | **6 sur 6** |

Les 24 cas utilisent le vrai modèle et un serveur MCP simulé. Toutes les réponses obtenues sont dans [docs/tests.md](https://github.com/ssabiridrissi-rgb/TalentDesk/blob/saad/docs/tests.md).

![Temps de réponse : 69 secondes en médiane pour une question sur un document, 0,7 seconde pour un oui ou un non](docs/images/temps.svg)

Le « oui » et le « non » sont rapides, car ils n'utilisent pas le modèle.

## 10. Difficultés rencontrées

Au premier essai avec le vrai modèle, 8 cas sur 24 échouaient. Ces erreurs ont guidé les contrôles ajoutés dans le code.

| Ce qui n'allait pas | Ce qui a été fait |
|---|---|
| Le modèle inventait un préavis de « 24 heures » | Une réponse affirmée sans outil est bloquée, puis vérifiée |
| Il annonçait « je prépare votre demande » sans rien faire | Le code le relance une fois |
| Il oubliait une partie de la demande de départ | Le code lui rappelle la première phrase |
| Une nouvelle question demandait 64 secondes de lecture | La consigne est lue au démarrage : environ 2 secondes ensuite |
| ChromaDB perdait parfois un passage après une mise à jour | L'index est recréé à neuf : aucune perte en 90 essais |

## 11. Installation

**Il faut :** Python 3.12, [uv](https://docs.astral.sh/uv/), [Ollama](https://ollama.com) et 16 Go de mémoire.

Dans PowerShell, à la racine du projet :

```powershell
git switch saad
Copy-Item .env.example .env
ollama pull qwen3.5:9b
uv sync --directory ia
uv run --directory ia python -m rag.creer_index
```

Dans le fichier `.env`, remplacer la valeur de `SECRET_JWT` par au moins 32 caractères au hasard. Pour en créer une :

```powershell
uv run --directory ia python -c "import secrets; print(secrets.token_hex(32))"
```

La dernière commande de l'installation télécharge le modèle d'embeddings la première fois, puis affiche chaque étape du RAG.

| Variable utile | Rôle |
|---|---|
| `LLM_MODELE` | Modèle utilisé par Ollama |
| `SECRET_JWT` | Signe les jetons. La même valeur pour le backend, le service IA et le serveur MCP |
| `MCP_URL` | Adresse du serveur MCP |
| `CHROMA_DOSSIER` | Dossier de l'index |

## 12. Lancement

Dans une première fenêtre, le serveur MCP de test :

```powershell
uv run --directory ia python -m simulation.mcp_simule
```

Dans une deuxième fenêtre, le service IA :

```powershell
uv run --directory ia python -m api.principal
```

- État du service : `http://localhost:8001/ia/sante`
- Documentation des routes : `http://localhost:8001/docs`

Le modèle a besoin d'une à deux minutes au premier démarrage. Pour une démonstration, fermer les autres applications.

## 13. Lancer les tests

```powershell
uv run --directory ia python -m pytest
uv run --directory ia python ../tests_integration/jouer_cas.py
uv run --directory ia python ../tests_integration/jouer_cas.py S1
```

La première commande lance les tests unitaires. La deuxième joue les 24 cas avec le vrai modèle, en 30 minutes environ. La troisième joue un seul cas.
Arrêter d'abord les deux services : le script les lance lui-même.

## 14. Organisation du code

```text
corpus/              12 documents RH, règles communes et script de création
ia/
  rag/               extraction, nettoyage, découpage, index, recherche
  agent/             graphe, prompts, outils, client MCP, calendrier
  api/               service IA, port 8001
  simulation/        serveur MCP de test, port 8002
  tests/             213 tests unitaires
tests_integration/   24 cas joués avec le vrai modèle
docs/                explications, résultats et images
```

| Document | Contenu |
|---|---|
| [docs/PARTIE_IA.md](https://github.com/ssabiridrissi-rgb/TalentDesk/blob/saad/docs/PARTIE_IA.md) | Chaque lot expliqué, avec les questions possibles |
| [docs/tests.md](https://github.com/ssabiridrissi-rgb/TalentDesk/blob/saad/docs/tests.md) | Les 24 cas et les réponses obtenues |
| [corpus/REGLES.md](https://github.com/ssabiridrissi-rgb/TalentDesk/blob/saad/corpus/REGLES.md) | Toutes les règles RH |
| [CONTRAT.md](CONTRAT.md) | Formats, routes et outils communs au binôme |
| [EXIGENCES.md](EXIGENCES.md) | Exigences du sujet et avancement |

## 15. Limites

- Le serveur MCP est encore une simulation. Les 24 cas seront rejoués avec le vrai serveur.
- 24 cas réussis ne garantissent pas toutes les phrases possibles.
- Sans carte graphique, les réponses sont lentes.
- Groq est prévu en secours, mais il n'a pas été testé.

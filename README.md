![TalentDesk : l'assistant RH qui cherche la règle, cite sa source et demande votre accord](docs/images/banniere.svg)

![Python 3.12](https://img.shields.io/badge/Python-3.12-1d55a8)
![LangGraph](https://img.shields.io/badge/Agent-LangGraph-1d55a8)
![Qwen3.5 9B](https://img.shields.io/badge/Mod%C3%A8le-Qwen3.5%209B%20local-1f6b45)
![ChromaDB](https://img.shields.io/badge/Index-ChromaDB-1d55a8)
![MCP](https://img.shields.io/badge/Outils-MCP-8a5a00)
![Tests](https://img.shields.io/badge/Tests%20unitaires-213%20%2F%20213-1f6b45)
![Cas](https://img.shields.io/badge/Cas%20du%20sujet-24%20%2F%2024-1f6b45)

# TalentDesk

TalentDesk est un assistant pour les procédures RH. L'employé écrit une phrase normale. L'assistant cherche la règle dans les documents, lit son dossier, calcule les jours et prépare la demande. Rien n'est créé sans son « oui ».

| | |
|---|---|
| **Projet** | Fin de module « Applications avancées de l'Intelligence Artificielle », sujet version 2 |
| **Formation** | 3ACINFO, Université Mundiapolis, Pr. Habib Ayad |
| **Binôme** | Saad Sabir Idrissi (partie IA) et Mohamed (base, serveur MCP, backend, interface) |
| **État** | Partie IA terminée et testée avec un serveur MCP simulé. Le reste est à faire |

Toutes les données et toutes les politiques sont fictives.

**Sommaire :** [Exemple](#un-exemple-réel) · [Fonctionnalités](#ce-que-lassistant-sait-faire) · [Architecture](#architecture) · [RAG](#le-rag) · [Agent](#lagent) · [Sécurité](#sécurité) · [Résultats](#résultats-des-tests) · [Installation](#installation) · [Lancement](#lancement) · [Suite](#ce-qui-reste-à-faire)

## Un exemple réel

![Karim demande une semaine de congé, voit le récapitulatif avec la source, puis confirme](docs/images/conversation.svg)

## Ce que l'assistant sait faire

| Demande de l'employé | Ce que fait l'assistant |
|---|---|
| « Quel préavis pour une semaine de congé ? » | Cherche la règle et cite le document, la section et la date d'effet |
| « Combien de jours me reste-t-il ? » | Lit le solde dans le dossier |
| « Congé exceptionnel ou sans solde ? » | Compare les deux dispositifs |
| « Trouve une formation Python à distance » | Cherche dans le catalogue |
| « Demande une attestation de travail » | Prépare la demande, puis attend le « oui » |
| « Et si je pars un jour plus tôt ? » | Reprend la demande précédente et recalcule |
| « Quelle sera l'augmentation l'an prochain ? » | Dit qu'il ne trouve pas et oriente vers le service RH |

## Architecture

![Architecture : l'interface appelle le backend, qui appelle le service IA, qui utilise le modèle, l'index et le serveur MCP](docs/images/architecture.svg)

- L'interface n'appelle que le backend.
- Le service IA ne lit jamais la base : il passe par le serveur MCP.
- Le modèle de langage tourne sur le PC. Aucune donnée ne part vers un service payant.

| Brique | Choix | Pourquoi |
|---|---|---|
| Agent | LangChain et LangGraph | Une vraie pause avant chaque demande, même après un redémarrage |
| Modèle | Qwen3.5 9B avec Ollama | Gratuit, local, et il sait appeler des outils |
| Embeddings | multilingual-e5-small, avec ONNX | Comprend le français sans carte graphique |
| Index | ChromaDB | Gratuit, sur le disque, avec filtres |
| Outils métier | MCP, transport Streamable HTTP | L'agent découvre les outils du serveur |
| Service | FastAPI | Routes simples, contrôlées par Pydantic |

## Le RAG

![Les documents sont extraits, nettoyés, découpés et indexés ; chaque question retrouve ensuite les bons passages](docs/images/rag.svg)

- **Découpage par règle :** la règle, le public visé et les exceptions restent ensemble.
- **Une seule version :** la politique de congés existe en deux versions. L'ancienne n'entre jamais dans l'index.
- **Qualité mesurée :** sur 94 questions, la bonne section est la première 69 fois, et parmi les 7 passages 93 fois.

## L'agent

![Le modèle choisit un outil, le code contrôle, puis l'employé confirme ou refuse](docs/images/agent.svg)

Le modèle peut se tromper. Le code vérifie donc ses choix :

- Il corrige l'année et complète une information que l'employé a déjà écrite.
- Il bloque une réponse donnée sans recherche, puis lance la vérification.
- Il écrit lui-même le récapitulatif, avec les nombres calculés par le serveur.

## Sécurité

| Risque | Protection |
|---|---|
| Lire le dossier d'un collègue | L'identité vient du jeton signé. Aucun outil ne permet de choisir l'employé |
| Créer une demande sans accord | Le serveur exige un identifiant de confirmation, ajouté par le code après le « oui » |
| Un document qui donne des ordres à l'assistant | Un document est lu comme une donnée. Une note piégée le vérifie dans les tests |
| Créer deux fois la même demande | Le même identifiant ne crée jamais deux demandes |
| Montrer un document réservé aux managers | La recherche filtre selon le rôle |

## Résultats des tests

Mesurés le 26/12/2026, sur un PC portable avec 16 Go de mémoire et sans carte graphique.

| Test | Résultat |
|---|---|
| Tests unitaires | **213 sur 213** |
| 10 requêtes du sujet (§17) | **10 sur 10** |
| 3 scénarios du sujet (§17) | **3 sur 3** |
| Autres points du §18 | **5 sur 5** |
| Erreurs et sécurité | **6 sur 6** |

Une réponse demande environ 20 à 100 secondes. Le « oui » prend de 1 à 2 secondes, car il n'utilise pas le modèle.
Toutes les réponses obtenues sont dans [docs/tests.md](docs/tests.md).

## Installation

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

## Lancement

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

## Lancer les tests

```powershell
uv run --directory ia python -m pytest
uv run --directory ia python ../tests_integration/jouer_cas.py
uv run --directory ia python ../tests_integration/jouer_cas.py S1
```

La première commande lance les tests unitaires. La deuxième joue les 24 cas avec le vrai modèle, en 30 minutes environ. La troisième joue un seul cas.
Arrêter d'abord les deux services : le script les lance lui-même.

## Organisation du code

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
| [docs/PARTIE_IA.md](docs/PARTIE_IA.md) | Chaque lot expliqué, avec les questions possibles |
| [docs/tests.md](docs/tests.md) | Les 24 cas et les réponses obtenues |
| [corpus/REGLES.md](corpus/REGLES.md) | Toutes les règles RH |
| [CONTRAT.md](CONTRAT.md) | Formats, routes et outils communs au binôme |
| [EXIGENCES.md](EXIGENCES.md) | Exigences du sujet et avancement |

## Limites

- Le serveur MCP est encore une simulation. Les 24 cas seront rejoués avec le vrai serveur.
- 24 cas réussis ne garantissent pas toutes les phrases possibles.
- Sans carte graphique, les réponses sont lentes.
- Groq est prévu en secours, mais il n'a pas été testé.

## Ce qui reste à faire

- [x] Corpus, RAG, agent et tests de la partie IA (Saad)
- [ ] Base de données, serveur MCP et backend (Mohamed)
- [ ] Interface : connexion, assistant, demandes, espace manager et RH (Mohamed)
- [ ] Fusion, puis 24 cas rejoués avec les vrais services
- [ ] Captures d'écran de l'application
- [ ] Mini-rapport (Mohamed) : à compléter
- [ ] Vidéo de démonstration : à compléter

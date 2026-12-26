# TalentDesk

Assistant RH intelligent pour les procédures internes et les demandes des collaborateurs.

- **Projet :** projet de fin de module « Applications avancées de l'Intelligence Artificielle », sujet version 2
- **Formation :** 3ACINFO, Université Mundiapolis, Pr. Habib Ayad
- **Membres :** Saad Sabir Idrissi (membre A) et Mohamed, nom à compléter (membre B)
- **État :** partie IA terminée et testée avec un serveur MCP simulé (branche `saad`). Base, serveur MCP, backend et écrans : à faire par Mohamed (branche `mohamed`).

## Description

L'employé écrit une phrase, par exemple « Je veux être en congé du 5 au 9 avril ». L'assistant cherche
la règle dans les documents internes, lit le dossier de l'employé, calcule les jours et montre un
récapitulatif. Après un « oui », la demande est créée, puis le manager la valide ou la refuse.

Toutes les données et toutes les politiques sont fictives.

## Technologies

| Brique | Choix |
|---|---|
| Orchestration IA | LangChain et LangGraph |
| Modèle | Qwen3.5 9B avec Ollama ; Groq en secours, par le fichier `.env` |
| Embeddings | intfloat/multilingual-e5-small |
| Base vectorielle | ChromaDB |
| Serveur MCP | FastMCP, transport Streamable HTTP |
| Backend | FastAPI |
| Interface | React, TypeScript, Vite |
| Base de données | SQLite |

## Architecture

```mermaid
flowchart LR
  I[Interface React] <--> B[Backend FastAPI<br>port 8000]
  B <--> A[Service IA<br>port 8001]
  A <--> L[Qwen3.5 9B<br>Ollama]
  A <--> C[(ChromaDB)]
  A <--> M[Serveur MCP<br>port 8002]
  M <--> S[(SQLite)]
  B <--> S
```

L'interface n'appelle que le backend. Le service IA ne lit jamais SQLite : il passe par le serveur MCP.

## Partage des lots

| Saad | Mohamed |
|---|---|
| A1. RAG | B1. Base de données |
| A2. Agent, client MCP, confirmation | B2. Serveur MCP |
| A4. Corpus | B3. Backend, connexion, rôles, règles RH, journal |
| A5. Tests | B4. Écrans RH et connexion |
| | A3. Écrans assistant et documents |
| | B5. README final et installation |

- [CONTRAT.md](CONTRAT.md) : noms, formats, ports et valeurs communs
- [EXIGENCES.md](EXIGENCES.md) : exigences du sujet, lot responsable et état

## Partie IA (Saad)

Le code est sur la branche `saad`, jusqu'à la fusion dans `main`.

| Lot | Ce qui est fait |
|---|---|
| A4. Corpus | 12 documents RH fictifs, en PDF, Word et texte, dont une politique en deux versions |
| A1. RAG | Lecture, nettoyage, découpage par règle, index ChromaDB et recherche avec sources |
| A2. Agent | Choix des outils, client MCP, confirmation avant chaque demande, mémoire des conversations |
| A5. Tests | Tests unitaires et 24 cas du sujet joués avec le vrai modèle |

L'agent suit trois règles :

- Une réponse sur une règle RH cite le document, la section et la date d'effet.
- Aucune demande n'est créée sans le « oui » de l'employé. C'est le code qui bloque, pas le modèle.
- L'identité vient du jeton de connexion. Le modèle ne la voit pas et ne peut pas la choisir.

### Dossiers

| Dossier | Contenu |
|---|---|
| `corpus/` | Documents, métadonnées et règles communes (`REGLES.md`) |
| `ia/rag/` | Extraction, découpage, index et recherche |
| `ia/agent/` | Agent LangGraph, prompts, outils et client MCP |
| `ia/api/` | Service IA, sur le port 8001 |
| `ia/simulation/` | Serveur MCP de test, à remplacer par celui de Mohamed |
| `ia/tests/`, `tests_integration/` | Tests unitaires et tests avec le vrai modèle |

### Installation de la partie IA

Il faut Python 3.12, [uv](https://docs.astral.sh/uv/) et [Ollama](https://ollama.com), avec 16 Go de mémoire. Dans PowerShell, à la racine du projet :

```powershell
git switch saad
Copy-Item .env.example .env
ollama pull qwen3.5:9b
uv sync --directory ia
uv run --directory ia python -m rag.creer_index
```

Dans le fichier `.env`, remplacer la valeur de `SECRET_JWT` par au moins 32 caractères au hasard.
Le premier lancement télécharge aussi le modèle d'embeddings.

### Lancement

Dans deux fenêtres PowerShell :

```powershell
uv run --directory ia python -m simulation.mcp_simule
```

```powershell
uv run --directory ia python -m api.principal
```

L'état du service est visible sur `http://localhost:8001/ia/sante`. Le modèle a besoin d'une à deux minutes au premier démarrage.

### Tests

```powershell
uv run --directory ia python -m pytest
uv run --directory ia python ../tests_integration/jouer_cas.py
```

La deuxième commande joue les 24 cas avec le vrai modèle, en 30 minutes environ sur un PC sans carte graphique.
Arrêter d'abord les deux services : le script les lance lui-même.

Résultats du 26/12/2026 : 213 tests unitaires sur 213 et 24 cas sur 24 réussis.

### Limites

- Les tests utilisent le serveur MCP simulé. Ils seront rejoués avec le vrai serveur après la fusion.
- Sans carte graphique, une réponse demande environ 20 à 90 secondes. Le « oui » prend environ une seconde.
- Groq est prévu en secours, mais il n'a pas été testé.

Sur la branche `saad`, `docs/PARTIE_IA.md` explique chaque lot et `docs/tests.md` contient toutes les réponses obtenues.

## Partie base, serveur MCP, backend et interface (Mohamed)

À compléter (lots B1 à B5 et A3), sur la branche `mohamed`.

## Liens

- Mini-rapport : à compléter
- Vidéo démonstrative : à compléter

# TalentDesk

Assistant RH intelligent pour les procédures internes et les demandes des collaborateurs.

- **Projet :** projet de fin de module « Applications avancées de l'Intelligence Artificielle », sujet version 2
- **Formation :** 3ACINFO, Université Mundiapolis, Pr. Habib Ayad
- **Membres :** Saad Sabir Idrissi (membre A) et Mohamed, nom à compléter (membre B)
- **État :** socle commun. Les fonctionnalités sont en cours de réalisation.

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

## Installation

À compléter (lot B5). Pour l'instant, seule l'interface démarre :

```powershell
Copy-Item .env.example .env
cd frontend
npm install
npm run dev
```

## Liens

- Mini-rapport : à compléter
- Vidéo démonstrative : à compléter

# Serveur MCP

Lot B2. Il remplace le serveur simulé de Saad, sur la même adresse : `http://localhost:8002/mcp`.

## Lancer

```powershell
uv run python -m base.creer_base
uv run python -m mcp_server.serveur
```

`SECRET_JWT` doit contenir au moins 32 caractères dans `.env`, sinon le serveur refuse de démarrer.

Pour lancer toute l'application d'un coup : `uv run python lancer.py`.

## Ce qui se passe quand Karim dit « oui »

```mermaid
sequenceDiagram
    actor Karim
    participant Agent as Agent (client MCP)
    participant MCP as Serveur MCP
    participant Regles as regles_rh
    participant Base as SQLite
    Agent->>MCP: verifier_demande_rh + jeton
    MCP->>Regles: étudier la demande
    Regles->>Base: solde, jours pris, contrat
    MCP-->>Agent: 5 jours, reste 7, Salma Bennani
    Agent-->>Karim: récapitulatif
    Karim->>Agent: oui
    Agent->>MCP: creer_demande_rh + jeton + X-Confirmation-Id
    MCP->>Regles: contrôler encore, puis créer
    Regles->>Base: une seule écriture
    MCP-->>Agent: DEM-0021, en attente
```

## Les cinq outils

| Outil | Type | Rôle |
|---|---|---|
| `consulter_dossier_employe` | lecture | contrat, soldes, demandes ou formations |
| `rechercher_formations` | lecture | sessions pas encore commencées |
| `calculer_conges` | lecture | jours décomptés et solde restant |
| `verifier_demande_rh` | lecture | contrôle complet, sans rien créer |
| `creer_demande_rh` | écriture | crée la demande confirmée |

## Les protections

- **Qui parle ?** L'identité vient du jeton signé, dans l'en-tête. Aucun outil n'a de paramètre « employé » : même trompé par une phrase, le modèle ne peut pas demander le dossier d'un collègue.
- **Accord obligatoire.** Sans `X-Confirmation-Id`, rien n'est créé. Le modèle ne voit pas cet en-tête.
- **Pas de doublon.** Le même « oui » envoyé deux fois donne la même demande.
- **Compte désactivé.** L'accès est coupé tout de suite, même si le jeton est encore valable.

## Suivi en direct

Chaque appel est noté dans `appels_mcp` dès qu'il finit : outil, réussite, durée. L'interface s'en sert pour montrer l'avancement pendant que l'assistant réfléchit. Aucun résultat n'est gardé dans cette table.

## Questions possibles du professeur

**Pourquoi ce n'est pas une simple API REST ?** L'agent se connecte avec le protocole MCP, demande la liste des outils, lit leur description et choisit. Rien n'est écrit en dur côté agent.

**Pourquoi Streamable HTTP et pas stdio ?** Le jeton et la confirmation passent dans les en-têtes, et le serveur reste un programme séparé.

**Et si le serveur tombe ?** L'agent répond que le serveur des dossiers RH est indisponible. Les questions sur les documents marchent encore.

## Tests

`tests/test_mcp.py` lance le vrai serveur et l'appelle avec un client MCP. Le client de l'agent de Saad a aussi été essayé à la main sur ce serveur. Les 36 cas joués avec le vrai modèle et ce serveur sont dans [tests_application.md](tests_application.md).

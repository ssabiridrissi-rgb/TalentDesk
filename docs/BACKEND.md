# Backend

Lot B3. C'est la seule adresse que l'interface appelle : il connecte les personnes, vérifie leurs droits, applique les règles RH et transmet les messages à l'assistant.

## Essayer

```powershell
uv sync
uv run python -m base.creer_base
uv run python -m backend.principal
```

Swagger est sur http://localhost:8000/docs. Envoyer `karim@talentdesk.test` et `TalentDesk2026` à `/api/auth/connexion`, copier le `jeton`, puis le coller dans « Authorize ».

Sans Ollama, un faux service IA donne des réponses fixes, pour travailler sur l'interface. Il ne crée aucune demande et ne sert jamais à la démonstration :

```powershell
uv run python -m tests.api.faux_ia
```

## L'idée principale

```mermaid
sequenceDiagram
    actor Karim
    participant Interface
    participant Backend
    participant IA as Service IA
    participant MCP as Serveur MCP
    actor Salma
    Karim->>Interface: « Je veux être en congé du 5 au 9 avril »
    Interface->>Backend: message et jeton
    Backend->>IA: message et même jeton
    IA->>MCP: lit le solde, contrôle la demande
    MCP-->>Backend: chaque appel est noté dans la base
    Backend-->>Interface: suivi en direct
    IA-->>Backend: récapitulatif, sources, outils
    Backend-->>Interface: message enregistré, boutons Confirmer et Annuler
    Karim->>Interface: Confirmer
    Interface->>Backend: confirmation
    Backend->>IA: confirmation
    IA->>MCP: crée la demande
    Salma->>Backend: valide avec un commentaire
    Backend->>Backend: contrôle le solde, puis retire 5 jours
```

Les formulaires n'utilisent pas l'IA : le backend appelle directement `regles_rh`, comme le serveur MCP. Si l'assistant est en panne, tout le reste fonctionne.

## Qui peut faire quoi

| Action | Employé | Manager | RH |
|---|---|---|---|
| Voir son dossier, faire et annuler ses demandes | oui | oui | oui |
| Voir le contrat ou le salaire d'une autre personne | non | non | oui |
| Décider une demande | non | son équipe | attestations, managers et autres RH |
| Voir le calendrier des absences | le sien | son équipe | tous |
| Gérer dossiers, sessions, comptes et documents, lire le journal | non | non | oui |

Personne ne valide sa propre demande. Un gestionnaire RH ne change ni son salaire, ni son solde, ni ses droits.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `backend/principal.py` | Assemble et démarre l'application |
| `backend/dependances.py` | Jeton, personne connectée et rôles |
| `backend/schemas.py` | Formats des entrées et des sorties |
| `backend/vues.py` | Passe des tables aux objets de l'API |
| `backend/erreurs.py` | Toutes les erreurs, au même format |
| `backend/client_ia.py` | Appels au service IA |
| `backend/attestation.py` | PDF avec QR code |
| `backend/routes/` | Les routes, un fichier par espace |

## Les bonus

| Bonus | Route | Comment ça marche |
|---|---|---|
| Suivi en direct | `/api/assistant/activite` | Le serveur MCP note chaque appel, l'interface les lit pendant l'attente |
| Simulateur d'absence | `/api/demandes/verifier` | Contrôle complet sans rien créer |
| Calendrier d'équipe | `/api/equipe/calendrier` | Une ligne par jour demandé dans la base ; `absents` signale les collègues déjà partis |
| Attestation PDF | `/api/demandes/{id}/attestation.pdf` | Créée à la demande, vérifiable avec son code |
| Contrôle de l'IA | `/api/journal/statistiques` | Temps médian, outils utilisés, raisons des échecs |

## Questions possibles du professeur

**Comment savez-vous qui est connecté ?** Après la connexion, le backend signe un jeton (JWT) avec une clé secrète. Le changer casse la signature. Aucune route d'employé n'accepte un identifiant : il vient toujours du jeton.

**Et si un compte est désactivé alors que son jeton est encore valable ?** Le compte est relu dans la base à chaque appel : l'accès s'arrête tout de suite.

**Comment garantir qu'un manager ne voit jamais un salaire ?** Chaque sortie a un format fixe. Un champ qui n'y est pas écrit est retiré, même si le code se trompe. Un test cherche les salaires dans les réponses du manager.

**Que devient une demande si le manager part ?** Le service n'a plus de manager, donc la demande passe au RH.

**Pourquoi un PDF sans signature électronique ?** Le code et le QR code suffisent pour vérifier que l'attestation existe. Une vraie signature demanderait un certificat.

## Tests

`uv run pytest tests/api` : une vraie base SQLite et un faux service IA sur un vrai port.

Le 26/12/2026, le parcours de Karim a aussi été joué avec le vrai service IA, le vrai serveur MCP et le backend : message, confirmation, décision de Salma, solde passé de 12 à 7. Seul le modèle de langage était remplacé par des réponses fixes. Le 27/12/2026, le même parcours a réussi avec Qwen3.5 9B sur un Mac M1.

## Limites

- Le nombre d'essais de mot de passe n'est pas limité.
- Un nouveau mot de passe ne ferme pas les sessions déjà ouvertes : elles durent 8 heures au plus. Pour les fermer tout de suite, désactiver le compte.
- L'attestation est créée avec le dossier actuel : si le poste change, un nouveau téléchargement montre le nouveau poste.
- Le QR code mène à `INTERFACE_URL`. Avec `localhost`, il ne s'ouvre que sur le même PC.

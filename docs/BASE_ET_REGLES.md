# Base de données et règles RH

Lot B1, plus les règles partagées par le serveur MCP et le backend.

## Essayer

```powershell
uv sync
uv run python -m base.creer_base
uv run pytest
```

La base est créée dans `donnees/talentdesk.db`. Pour tout effacer et recommencer : `uv run python -m base.creer_base --reinitialiser`.

Comptes fictifs, tous avec le mot de passe `TalentDesk2026` :

| Compte | Rôle | Pour montrer |
|---|---|---|
| `karim@talentdesk.test` | employé | une semaine de congé, solde de 12 jours |
| `nadia@talentdesk.test` | employée | une formation à distance |
| `mehdi@talentdesk.test` | employé | trop récent pour le télétravail |
| `omar@talentdesk.test` | employé en CDD | pas de congé sans solde |
| `manager@talentdesk.test` | manager (Salma) | valider les demandes de l'équipe Projets |
| `rh@talentdesk.test` | gestionnaire RH (Hind) | attestations, dossiers, documents |

## L'idée principale

```mermaid
flowchart LR
    json[corpus/regles.json] --> docs[Documents lus par l'assistant]
    json --> regles[regles_rh]
    mcp[Serveur MCP] --> regles
    api[Backend] --> regles
    regles --> base[(SQLite)]
```

Les valeurs, comme les 15 jours de préavis, sont écrites une seule fois dans `corpus/regles.json`. Les documents de l'assistant et les contrôles du code viennent du même fichier. L'assistant ne peut donc pas expliquer une règle et en appliquer une autre.

Le chat et les formulaires appellent les mêmes fonctions. Une demande reçoit la même réponse des deux côtés.

## Les tables

```mermaid
erDiagram
    services ||--o{ employes : contient
    employes ||--|| contrats : a
    employes ||--|| utilisateurs : "se connecte avec"
    employes ||--o{ soldes : a
    employes ||--o{ demandes : fait
    types_conges ||--o{ soldes : ""
    demandes ||--o{ jours_demandes : couvre
    demandes ||--o| validations : reçoit
    demandes ||--o| inscriptions : ""
    demandes ||--o| attestations : produit
    sessions ||--o{ inscriptions : reçoit
    employes ||--o{ conversations : ouvre
    conversations ||--o{ messages : contient
    employes ||--o{ journal_agent : ""
    employes ||--o{ appels_mcp : ""
```

S'ajoutent `jours_feries` et `documents`.

| Choix | Raison |
|---|---|
| Les places restantes ne sont pas enregistrées | Elles sont calculées à partir des demandes actives, donc jamais fausses |
| Une ligne par jour demandé (`jours_demandes`) | Trouver un chevauchement ou un absent devient une simple recherche |
| `confirmation_id` est unique | Le même « oui » ne crée jamais deux demandes |
| Le solde ne peut pas être négatif | La base elle-même refuse, même si le code se trompe |
| Une seule écriture à la fois | Deux employés ne prennent pas la même dernière place |
| `appels_mcp` ne garde aucun résultat | Un résultat peut contenir un salaire |

## Les fichiers

| Fichier | Rôle |
|---|---|
| `base/modeles.py` | Les tables |
| `base/connexion.py` | `base.lire()` et `base.ecrire()` |
| `base/donnees_demo.py`, `base/creer_base.py` | Données fictives et commande de création |
| `regles_rh/controles.py` | Les règles seules, sans base |
| `regles_rh/demandes.py` | Contrôler, créer, annuler, décider |
| `regles_rh/consultation.py` | Lire un dossier, chercher une formation |

## Questions possibles du professeur

**Pourquoi SQLite ?** Un seul fichier, rien à installer, et le sujet l'accepte. Le mode WAL permet au backend et au serveur MCP de l'utiliser ensemble.

**Quand le solde diminue-t-il ?** À la validation. Les demandes en attente sont déjà comptées dans le contrôle : on ne peut pas demander deux fois les mêmes jours de solde.

**Comment sont gardés les mots de passe ?** Seule une empreinte scrypt est enregistrée, avec un sel différent pour chacun.

**Et si on installe le projet un autre jour ?** Les dates sont calculées à partir du jour d'installation. Les tests vérifient 29 dates sur une année.

## Limites

- Les fêtes dont la date change chaque année ne sont pas dans le calendrier.
- L'acquisition de 1,5 jour par mois est expliquée par l'assistant, mais le solde n'augmente pas automatiquement.
- Le congé de Karim, du 5 au 9 avril 2027, doit être demandé au plus tard le 21 mars 2027.

# API du backend

Contrat entre le backend (port 8000) et l'interface. Il complète la partie 5 de [CONTRAT.md](../CONTRAT.md).
Le backend et les écrans sont écrits en parallèle à partir de ce fichier : tout changement se fait ici d'abord.

## Règles générales

- Toutes les routes demandent `Authorization: Bearer <jeton>`, sauf la connexion et la vérification d'une attestation.
- Dates : `AAAA-MM-JJ`. Moments : `AAAA-MM-JJTHH:MM:SS`, heure locale.
- Erreurs : `{"erreur": {"code": "…", "message": "…"}}`. L'interface affiche `message` tel quel.

| Statut HTTP | Codes |
|---|---|
| 401 | `NON_CONNECTE` : jeton absent, faux ou expiré, compte désactivé, mauvais mot de passe |
| 403 | `NON_AUTORISE` |
| 404 | `INTROUVABLE` |
| 409 | `DEMANDE_DEJA_TRAITEE`, `DOCUMENT_EXISTANT`, `EMAIL_EXISTANT` |
| 422 | `REQUETE_INVALIDE` et toutes les règles RH (`SOLDE_INSUFFISANT`, `PREAVIS_NON_RESPECTE`, …) |
| 503 | `IA_INDISPONIBLE`, `MODELE_INDISPONIBLE` |

## Objets communs

**Utilisateur**

```json
{"employe_id": 1, "nom": "Karim Alaoui", "email": "karim@talentdesk.test", "role": "employe", "service": "Projets", "poste": "Chef de projet junior"}
```

**Demande**

```json
{
  "id": 21, "numero": "DEM-0021", "type": "conge", "sous_type": "annuel",
  "dates": ["2027-04-05", "2027-04-09"], "nombre_jours": 5, "motif": null,
  "statut": "en_attente", "origine": "assistant", "creee_le": "2026-12-26T10:00:00",
  "validateur": "Salma Bennani (manager)", "annulable": true,
  "session": null, "decision": null, "attestation": null
}
```

- `type` : `conge`, `teletravail`, `formation`, `attestation`. `statut` : `en_attente`, `validee`, `refusee`, `annulee`.
- `dates` : début et fin ; chaque jour pour le télétravail ; vide pour une attestation.
- `session` : `{"id", "titre"}` pour une formation.
- `decision` : `{"decision", "commentaire", "validateur", "decidee_le"}` après une décision.
- `attestation` : `{"code", "emise_le"}` quand le PDF est disponible.

**Demande d'équipe** : une demande, avec en plus `employe` (`{"id", "nom", "service"}`) et `absents` : les collègues déjà absents
sur la même période, `[{"nom", "type", "statut", "dates"}]`. Jamais de salaire ni de contrat.

**Session** : `id`, `titre`, `competence`, `description`, `date_debut`, `date_fin`, `duree_jours`, `modalite` (`distance`,
`presentiel`), `places`, `places_restantes`, `deja_demandee`.

## Connexion

| Route | Entrée | Sortie |
|---|---|---|
| `POST /api/auth/connexion` | `email`, `mot_de_passe` | `jeton`, `utilisateur` |
| `GET /api/moi` | | `utilisateur` |

## Employé (tous les rôles, pour son propre dossier)

| Route | Entrée | Sortie |
|---|---|---|
| `GET /api/tableau-de-bord` | | `soldes[]`, `prochaines_absences[]` (demandes), `demandes_en_cours[]`, `formations[]` (demandes), `a_valider` (nombre) |
| `GET /api/dossier` | | `utilisateur`, `contrat` (`type_contrat`, `date_embauche`, `date_fin`, `poste`, `service`, `salaire`, `anciennete_mois`, `manager`), `soldes[]` (`type_conge`, `solde`, `en_attente`, `disponible`) |
| `GET /api/formations` | `?competence`, `?modalite`, `?date_debut`, `?date_fin`, `?duree_max_jours` | `sessions[]` |
| `GET /api/calendrier` | `?date_debut`, `?date_fin` | `feries[]` (`date`, `nom`), `absences[]` (demandes de l'employé) |
| `GET /api/demandes` | `?statut`, `?type` | `demandes[]`, de la plus récente à la plus ancienne |
| `POST /api/demandes/verifier` | saisie | `nombre_jours`, `solde_restant`, `validateur`, `anomalies[]` (`code`, `message`) |
| `POST /api/demandes` | saisie | 201, `demande` |
| `POST /api/demandes/{id}/annuler` | | `demande` |
| `GET /api/demandes/{id}/attestation.pdf` | | le fichier PDF |

- **Saisie** : `type`, `sous_type?`, `dates[]`, `motif?`, `session_id?`, comme `creer_demande_rh`.
- `/api/demandes/verifier` ne crée rien. Le simulateur d'absence l'appelle à chaque changement de date.
- L'interface demande une confirmation avant de créer ou d'annuler.

## Vérifier une attestation (sans connexion)

`GET /api/attestations/{code}` renvoie `valide`, `type`, `emise_le`, `nom`. Jamais le salaire. Un code inconnu renvoie 404.

## Manager et RH

| Route | Entrée | Sortie |
|---|---|---|
| `GET /api/equipe/demandes` | `?statut` | `demandes[]` (demandes d'équipe) que la personne connectée peut décider ou a décidées |
| `POST /api/demandes/{id}/decision` | `decision` (`validee`, `refusee`), `commentaire` | `demande` |
| `GET /api/equipe/calendrier` | `date_debut`, `date_fin` | `employes[]` (`id`, `nom`, `absences[]` : `type`, `statut`, `jours[]`), `feries[]` |

- Le manager voit son équipe. Le RH voit tous les employés dans le calendrier.
- Un refus sans commentaire renvoie `COMMENTAIRE_REQUIS`.

## Assistant

| Route | Entrée | Sortie |
|---|---|---|
| `GET /api/conversations` | | `conversations[]` (`id`, `titre`, `modifiee_le`) |
| `GET /api/conversations/{id}` | | `id`, `titre`, `messages[]` |
| `POST /api/assistant/messages` | `conversation_id` (`null` pour une nouvelle), `message` | `conversation_id`, `message` |
| `POST /api/assistant/confirmations` | `conversation_id`, `confirmation_id`, `accepte` | `conversation_id`, `message` |
| `GET /api/assistant/activite` | `?apres` (dernier `id` reçu, `0` au début) | `appels[]` (`id`, `outil`, `detail`, `succes`, `code_erreur`, `duree_ms`, `appele_le`) |

**Message** : `id`, `auteur` (`employe`, `assistant`), `texte`, `sources[]`, `outils[]`, `confirmation`, `confirmation_etat`
(`en_attente`, `acceptee`, `refusee`, `remplacee` ou `null`), `duree_ms`, `cree_le`. Les formats de `sources`, `outils` et `confirmation`
sont ceux du service IA.

**Suivi en direct.** Une réponse prend 20 à 100 secondes. Avant d'envoyer le message, l'interface lit le dernier `id` d'activité.
Pendant l'attente, elle appelle `/api/assistant/activite` chaque seconde et affiche les nouvelles étapes : « Solde lu », « Règles contrôlées ».
La recherche dans les documents n'y apparaît pas : elle se fait dans le service IA.

## Gestion RH (rôle `rh`)

| Route | Entrée | Sortie |
|---|---|---|
| `GET /api/employes` | `?recherche`, `?service_id` | `employes[]` (`utilisateur`, `actif`, `type_contrat`, `solde`) |
| `GET /api/employes/{id}` | | comme `/api/dossier`, avec `demandes[]` et `actif` |
| `PUT /api/employes/{id}` | `poste`, `service_id`, `type_contrat`, `date_fin?`, `salaire`, `solde` | le dossier modifié |
| `GET /api/services` | | `services[]` (`id`, `nom`, `manager`) |
| `GET /api/demandes/toutes` | `?statut`, `?type` | `demandes[]` (demandes d'équipe) |
| `POST /api/formations`, `PUT /api/formations/{id}` | champs d'une session, sans `places_restantes` | `session` |
| `GET /api/utilisateurs` | | `utilisateurs[]` avec `actif` |
| `POST /api/utilisateurs` | `prenom`, `nom`, `email`, `mot_de_passe`, `role`, `service_id`, `poste`, `type_contrat`, `date_embauche`, `date_fin?`, `salaire`, `solde` | 201, `utilisateur` |
| `PUT /api/utilisateurs/{id}` | `role?`, `actif?`, `mot_de_passe?` | `utilisateur` |
| `GET /api/journal` | `?outil`, `?succes`, `?page` | `entrees[]` (`id`, `employe`, `outil`, `parametres`, `resultat`, `succes`, `cree_le`), `total` |
| `GET /api/journal/statistiques` | | `reponses`, `duree_mediane_ms`, `appels`, `taux_succes`, `par_outil[]` (`outil`, `appels`, `echecs`), `par_erreur[]` (`code`, `nombre`) |
| `GET /api/documents` | | `documents[]` |
| `POST /api/documents` | formulaire du service IA | document ajouté, ou 409 `DOCUMENT_EXISTANT` : confirmer, puis renvoyer avec `remplacer=true` |
| `POST /api/documents/reindexer` | | `documents`, `fragments` |
| `GET /api/sante` | | état du service IA, du modèle, de l'index et du serveur MCP |

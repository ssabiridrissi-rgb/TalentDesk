# Contrat commun

Ce fichier garantit que les branches `saad` et `mohamed` fonctionnent ensemble.
**Aucun nom, champ, port ou valeur ne change sans l'accord des deux.**

La partie 9 contient des propositions. Elles ne font pas partie du contrat tant qu'elles ne sont pas cochées.

## 1. Circuit

Interface → Backend (8000) → Service IA (8001) → Serveur MCP (8002) → SQLite

- L'interface n'appelle que le backend.
- Le service IA n'accède jamais à SQLite : il passe par MCP.
- Le backend enregistre les conversations, les métadonnées des documents et le journal, à partir des réponses du service IA.
- Le service IA garde seulement l'état de l'agent et l'index ChromaDB.

## 2. Identité

Le backend crée un JWT signé (HS256, `SECRET_JWT`) avec : `sub`, `employe_id`, `role` (`employe`, `manager`, `rh`),
`service_id`, `exp`. Il est transmis dans `Authorization: Bearer …` jusqu'au serveur MCP, qui le vérifie.
Le modèle ne voit jamais l'identité comme paramètre et ne peut pas la choisir.

## 3. Outils MCP

| Outil | Paramètres | Données renvoyées |
|---|---|---|
| `consulter_dossier_employe` | `rubrique` (`contrat`, `soldes`, `demandes`, `formations`), `date_debut?`, `date_fin?` | `rubrique`, `elements[]` |
| `rechercher_formations` | `competence?`, `modalite?` (`distance`, `presentiel`), `date_debut?`, `date_fin?`, `duree_max_jours?` | `sessions[]` : `id`, `titre`, `date_debut`, `date_fin`, `duree_jours`, `modalite`, `places_restantes` |
| `calculer_conges` | `date_debut`, `date_fin`, `type_conge` (`annuel`, `exceptionnel`, `sans_solde`) | `jours_decomptes`, `solde_actuel`, `solde_restant` |
| `creer_demande_rh` | `type` (`conge`, `teletravail`, `formation`, `attestation`), `sous_type?`, `dates[]`, `motif?`, `session_id?` | `numero`, `statut`, `validateur` |

- Dates au format `AAAA-MM-JJ`. Pour un congé, `dates` contient le début et la fin ; pour le télétravail, chaque jour demandé.
- `sous_type` : type de congé, ou `travail` / `salaire` pour une attestation.
- Succès : `{"ok": true, "donnees": {…}}`
- Échec : `{"ok": false, "erreur": {"code": "…", "message": "…"}}`
- Codes : `SOLDE_INSUFFISANT`, `DATES_INVALIDES`, `CHEVAUCHEMENT`, `SESSION_COMPLETE`, `PREAVIS_NON_RESPECTE`, `NON_ELIGIBLE`, `NON_AUTORISE`, `INTROUVABLE`, `CONFIRMATION_REQUISE`, `MCP_INDISPONIBLE` (créé par le client).
- `creer_demande_rh` exige l'en-tête `X-Confirmation-Id`, ajouté par le code après le « oui ». Sans lui : `CONFIRMATION_REQUISE`. Le même identifiant ne crée jamais deux demandes.

## 4. Routes du service IA (Saad)

| Route | Entrée | Sortie |
|---|---|---|
| `POST /ia/messages` | `conversation_id`, `message` | `reponse`, `sources[]`, `outils[]`, `confirmation` ou `null` |
| `POST /ia/confirmations` | `conversation_id`, `confirmation_id`, `accepte` | même format que ci-dessus |
| `GET /ia/documents` | | `documents[]` |
| `POST /ia/documents` | fichier, métadonnées, `remplacer` | document indexé, ou erreur 409 si une confirmation est nécessaire |
| `POST /ia/documents/reindexer` | | nombre de documents et de fragments |
| `GET /ia/sante` | | état du modèle, de l'index et du MCP |

- `sources[]` : `document`, `section`, `version`, `date_effet`, `extrait`.
- `outils[]` : `nom`, `parametres`, `resultat`, `succes`.
- `confirmation` : `id`, `type`, `dates`, `nombre_jours`, `solde_restant`, `motif`, `validateur`.

## 5. Routes du backend (Mohamed)

- `POST /api/auth/connexion`, `GET /api/moi`
- `GET /api/dossier`, `GET /api/formations`
- `GET /api/demandes`, `POST /api/demandes`, `POST /api/demandes/{id}/annuler`
- `GET /api/equipe/demandes`, `POST /api/demandes/{id}/decision` (`validee` ou `refusee`, commentaire)
- `GET /api/conversations`, `GET /api/conversations/{id}`
- `POST /api/assistant/messages`, `POST /api/assistant/confirmations` : relais vers le service IA
- `GET` et `POST /api/documents`, `POST /api/documents/reindexer` : relais, réservé au rôle `rh`
- `GET` et `POST /api/utilisateurs`, `GET /api/journal` : réservés au rôle `rh`

Erreurs HTTP : `{"erreur": {"code": "…", "message": "…"}}`

## 6. Valeurs des règles (fictives)

| Règle | Valeur |
|---|---|
| Jours décomptés | du lundi au vendredi, sans les jours fériés |
| Préavis de congé, moins de 5 jours | 3 jours calendaires |
| Préavis de congé, 5 jours ou plus | 15 jours calendaires |
| Ancienne politique de congés (version 1, 2025-01-01) | préavis unique de 10 jours ; ne doit plus être utilisée |
| Politique de congés en vigueur | version 2, date d'effet 2026-09-01 |
| Télétravail | 3 mois d'ancienneté, 2 jours par semaine au maximum |
| Formation | 6 mois d'ancienneté, 2 formations par an au maximum |
| Congé exceptionnel | payé, 3 jours au maximum, justificatif demandé |
| Congé sans solde | non payé, 12 mois d'ancienneté, 30 jours au maximum |
| Frais professionnels | demande dans les 60 jours, avec justificatifs |

## 7. Personnages de démonstration

| Compte | Situation |
|---|---|
| karim@talentdesk.test | CDI, 5 ans d'ancienneté, solde de 12 jours |
| nadia@talentdesk.test | CDI, 3 ans d'ancienneté, aucune formation cette année |
| mehdi@talentdesk.test | CDI, recruté 62 jours avant l'installation, solde de 3 jours |
| manager@talentdesk.test | manager du service de Karim, Nadia et Mehdi |
| rh@talentdesk.test | gestionnaire RH |

Les dates des sessions de formation sont calculées à partir du jour d'installation, pour que « le mois prochain »
donne toujours un résultat. Le cas de Karim garde ses dates fixes, sans jour férié cette semaine-là.

## 8. Variables du `.env.example`

`LLM_FOURNISSEUR`, `LLM_MODELE`, `OLLAMA_URL`, `GROQ_API_KEY`, `EMBEDDINGS_MODELE`, `CHROMA_DOSSIER`, `SECRET_JWT`,
`BACKEND_URL`, `IA_URL`, `MCP_URL`, `BASE_CHEMIN`, `VITE_API_URL`, `VITE_MODE_SIMULATION`

## 9. Propositions à valider par Saad et Mohamed

Cocher une ligne seulement quand les deux sont d'accord, puis la recopier dans la partie concernée.

**Accord de Mohamed le 26/12/2026 sur P1 à P15.** Saad coche les lignes où son accord n'est pas encore écrit.

- [x] **P1. Contrôle avant confirmation.** Ajouter l'outil MCP de lecture `verifier_demande_rh` : mêmes paramètres que
  `creer_demande_rh`, réponse `nombre_jours`, `solde_restant`, `validateur`, `anomalies[]` (`code`, `message`).
  Sans lui, le récapitulatif ne peut pas afficher le validateur ni les anomalies avant le « oui ».
  Accord de Saad le 26/12/2026 : l'agent l'utilise déjà. **Mohamed doit le créer dans son serveur MCP.**
- [ ] **P2. Validateur.** Le RH traite les attestations et les demandes des managers.
- [ ] **P3. Solde.** Il est déduit à la validation. Les demandes en attente sont comptées dans le contrôle.
- [x] **P4. Champs de `elements[]`.**
  `contrat` : `type_contrat`, `date_embauche`, `poste`, `service`, `salaire`.
  `soldes` : `type_conge`, `solde`.
  `demandes` : `numero`, `type`, `sous_type`, `dates`, `nombre_jours`, `statut`.
  `formations` : `titre`, `date_debut`, `date_fin`, `statut`.
  Accord de Saad le 26/12/2026.
- [ ] **P5. Erreurs du service IA.** Même format que le backend, avec `MODELE_INDISPONIBLE`, `DOCUMENT_INVALIDE`, `DOCUMENT_EXISTANT`,
  `REQUETE_INVALIDE`, `ERREUR_INTERNE`. Le service IA utilise déjà ces codes.
- [ ] **P6. Connexion.** `POST /api/auth/connexion` reçoit `email`, `mot_de_passe` et renvoie `jeton`, `utilisateur`.
  `GET /api/moi` renvoie `utilisateur` : `employe_id`, `nom`, `email`, `role`. Le socle de l'interface utilise déjà ce format.
- [ ] **P7. Routes RH exigées par le sujet.** Gestion des dossiers et des sessions, suivi de toutes les demandes, historique des validations.
- [x] **P8. Contrat CDD.** Ajouter un employé en CDD. Règle : un CDD ne peut pas demander de congé sans solde. Accord de Saad le 26/12/2026.
- [ ] **P9. Préavis.** Le seuil de 5 jours porte sur les jours décomptés.
- [ ] **P10. Sessions de démonstration.** Python à distance de 2 jours au plus, analyse de données à distance le mois prochain,
  gestion de projet ce trimestre, et une session complète.
- [x] **P11. État de l'agent.** Ajouter la variable `AGENT_ETAT_CHEMIN`, pour garder les conversations après un redémarrage.
  Accord de Saad le 26/12/2026. Sans cette variable, le service utilise `donnees/agent.db`.
- [ ] **P12. Versions.** `mcp` 1.30.0 et `fastmcp` 3.4.17 : le client MCP de LangChain ne fonctionne pas avec `mcp` 2.
- [ ] **P13. Règles communes.** `corpus/regles.json` contient toutes les valeurs, les jours fériés et les précisions ajoutées
  (annulation, report, validateur, congé exceptionnel sans préavis). Le serveur applique celles où `controle_serveur` vaut `true`.
  Deux codes d'erreur s'ajoutent : `COMMENTAIRE_REQUIS` et `MOTIF_REQUIS`.
- [x] **P14. Ancienneté de Mehdi.** Décidé par Saad le 26/12/2026, à annoncer à Mohamed : recruté 62 jours avant l'installation, au lieu de 60.
  Il a ainsi toujours 2 mois complets, donc 3 jours acquis. La partie 7 est à jour.
  Pour la démonstration, choisir une semaine dont le vendredi n'est pas férié : le vendredi 1er janvier 2027 est férié.
- [ ] **P15. Import d'une nouvelle version.** Les métadonnées de `POST /ia/documents` acceptent `code`, le document remplacé si son titre a changé.
- [ ] **P16. Demande déjà traitée.** Le backend ajoute le code `DEMANDE_DEJA_TRAITEE`, si une demande est décidée ou annulée deux fois.
  L'agent ne le reçoit jamais.
- [ ] **P17. Nom du validateur.** `validateur` contient le nom complet : « Salma Bennani (manager) » ou « Service RH ».
- [ ] **P18. Sessions commencées.** `rechercher_formations` ne renvoie que les sessions pas encore commencées, de la plus proche à la plus lointaine.

# Toutes les règles RH

Fichier créé par `generer_corpus.py` à partir de `regles.json`. Ne pas le modifier à la main.

« Contrôle » : oui si le serveur doit bloquer ou appliquer la règle. Non si elle est seulement expliquée.

| Règle | Valeur | Contrôle | Code d'erreur | Source |
|---|---|---|---|---|
| Jours comptés dans une absence | du lundi au vendredi, sans les jours fériés | oui |  | Politique de congés, section 3 |
| Jours de congé annuel acquis par mois complet travaillé | 1.5 | non |  | Politique de congés, section 2 |
| Nombre de jours décomptés à partir duquel le préavis long s'applique | 5 | oui | `PREAVIS_NON_RESPECTE` | Politique de congés, section 5 |
| Préavis en jours calendaires, sous le seuil | 3 | oui | `PREAVIS_NON_RESPECTE` | Politique de congés, section 5 |
| Préavis en jours calendaires, à partir du seuil | 15 | oui | `PREAVIS_NON_RESPECTE` | Politique de congés, section 5 |
| Types de congé sans préavis | exceptionnel | oui |  | Politique de congés, section 5 |
| Congé annuel : solde moins demandes en attente moins jours demandés, jamais négatif |  | oui | `SOLDE_INSUFFISANT` | Politique de congés, section 6 |
| Moment où les jours sont retirés du solde ; ils sont rendus en cas d'annulation | à la validation | oui |  | Politique de congés, sections 6 et 9 |
| La fin ne précède pas le début, aucune date passée, au moins un jour décompté |  | oui | `DATES_INVALIDES` | Politique de congés, section 3 |
| Aucun jour commun avec un congé ou un télétravail en attente ou validé |  | oui | `CHEVAUCHEMENT` | Politique de congés, section 7 |
| Jours de congé annuel reportables sur l'année suivante | 5 | non |  | Politique de congés, section 10 |
| Date limite pour prendre les jours reportés | 30 juin | non |  | Politique de congés, section 10 |
| Jours décomptés au maximum par événement | 3 | oui | `NON_ELIGIBLE` | Politique de congés, section 11 |
| Ancienneté minimale en mois | 12 | oui | `NON_ELIGIBLE` | Politique de congés, section 12 |
| Jours décomptés au maximum par demande | 30 | oui | `NON_ELIGIBLE` | Politique de congés, section 12 |
| Contrats autorisés ; un CDD n'y a pas droit | CDI | oui | `NON_ELIGIBLE` | Politique de congés, section 12 |
| Ancienneté minimale en mois | 3 | oui | `NON_ELIGIBLE` | Charte de télétravail, section 2 |
| Jours au maximum par semaine, du lundi au vendredi | 2 | oui | `NON_ELIGIBLE` | Charte de télétravail, section 3 |
| Ancienneté minimale en mois | 6 | oui | `NON_ELIGIBLE` | Politique de formation, section 2 |
| Formations au maximum par année civile, demandes en attente et validées | 2 | oui | `NON_ELIGIBLE` | Politique de formation, section 3 |
| La session doit avoir au moins une place libre |  | oui | `SESSION_COMPLETE` | Politique de formation, section 5 |
| Personne qui traite chaque demande | conge : manager, teletravail : manager, formation : manager, attestation : rh, demande_d_un_manager : rh | oui | `NON_AUTORISE` | Politique de congés, section 8 ; Demande d'attestation, section 4 |
| Possible si la demande est en attente, ou validée et pas encore commencée |  | oui | `NON_AUTORISE` | Politique de congés, section 9 |
| Un refus doit avoir un commentaire | obligatoire | oui |  | Guide du manager, section 4 |
| Jours ouvrés conseillés au manager pour répondre | 5 | non |  | Guide du manager, section 3 |
| Jours ouvrés pour préparer une attestation | 3 | non |  | Demande d'attestation, section 5 |
| Jours calendaires pour demander un remboursement | 60 | non |  | Remboursement des frais professionnels, section 2 |
| Plafond en dirhams par nuit d'hôtel | 900 | non |  | Remboursement des frais professionnels, section 4 |
| Plafond en dirhams par repas | 150 | non |  | Remboursement des frais professionnels, section 5 |
| Dirhams par kilomètre avec un véhicule personnel | 2.5 | non |  | Remboursement des frais professionnels, section 3 |
| Valeur maximale en dirhams d'un cadeau accepté | 500 | non |  | Code de conduite, section 5 |
| Heures pour transmettre un arrêt de travail | 48 | non |  | Règlement intérieur, section 5 |

## Jours fériés du calendrier de démonstration

- 1er janvier : Nouvel an
- 11 janvier : Manifeste de l'indépendance
- 14 janvier : Nouvel an amazigh
- 1er mai : Fête du travail
- 30 juillet : Fête du trône
- 14 août : Oued Ed-Dahab
- 20 août : Révolution du roi et du peuple
- 21 août : Fête de la jeunesse
- 31 octobre : Fête de l'unité
- 6 novembre : Marche verte
- 18 novembre : Fête de l'indépendance

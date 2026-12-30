# Interface de TalentDesk

React, TypeScript et Vite. L'interface parle seulement au backend, au format de [docs/API.md](../docs/API.md).

## Lancer

```powershell
npm install
npm run simulation
```

Ouvrir http://localhost:5173. Cette commande utilise de fausses réponses : ni backend, ni base, ni modèle à lancer.
Les comptes sont ceux de [docs/BASE_ET_REGLES.md](../docs/BASE_ET_REGLES.md), avec le mot de passe `TalentDesk2026`.

| Commande | Effet |
|---|---|
| `npm run dev` | Interface reliée au vrai backend (`VITE_API_URL` dans `.env`) |
| `npm run simulation` | Interface avec les fausses réponses |
| `npm run tester` | Tests dans un vrai navigateur, avec les fausses réponses. La première fois : `npx playwright install chromium` |
| `npm run build` | Contrôle des types, puis version finale dans `dist/` |

## Les dossiers

| Dossier | Rôle |
|---|---|
| `src/api` | Appels au backend, formats de l'API, connexion |
| `src/pages/rh`, `src/pages/ia` | Un fichier par écran |
| `src/routes` | Adresses, menu et rôles autorisés |
| `src/composants` | Morceaux communs : carreaux, murs de jours, champs, fenêtre de confirmation, tableau |
| `src/outils` | Dates et textes en français |
| `src/style` | Couleurs et textes, carreaux, mise en place des pages, images |
| `src/simulation` | Faux backend dans le navigateur |
| `e2e` | Tests |

## Les choix à savoir expliquer

- **Les règles RH ne sont pas dans l'interface.** À chaque changement de date, elle demande au backend d'étudier la demande et affiche sa réponse. Le faux backend en a une copie simplifiée, qui lit ses valeurs dans `corpus/regles.json`.
- **Cacher une page n'est pas une sécurité.** Le menu suit le rôle pour le confort. Le backend contrôle les droits à chaque appel.
- **Le jeton est gardé dans l'onglet** (`sessionStorage`) et disparaît à sa fermeture. S'il expire, la personne se reconnecte et retrouve sa page.
- **Une réponse en retard n'écrase jamais une plus récente.** C'est important pour l'assistant, qui peut répondre après 100 secondes.
- **L'attente montre les vraies étapes.** Pendant la réponse, l'interface lit chaque seconde les outils appelés par l'agent.

## Le style « Le mur »

Un jour, un carreau de zellige. La couleur dit la nature du jour (vert : congé, miel : télétravail, bleu : formation).
La terre crue dit « en attente » : le carreau est émaillé quand la demande est validée.

| Fichier de `src/style` | Contenu |
|---|---|
| `base.css` | Couleurs, polices, boutons, champs, fenêtres |
| `carreaux.css` | Carreaux, murs de l'année, du mois et de l'équipe, mouvements |
| `pages.css` | Cadre, colonnes, tableaux, puis chaque page |

- **La couleur ne parle jamais seule** : une lettre (C, T ou F) ou un mot la double.
- **Tout le mur se fait au clavier** : flèches pour bouger, Entrée pour choisir. Les champs de dates restent à côté.
- **Sur téléphone**, le mur montre un mois et les tableaux deviennent des fiches.
- **Les mouvements s'arrêtent** si l'ordinateur demande moins d'animations.

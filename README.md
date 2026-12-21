# Mijn taken · Naschoolse Begeleiding (Antwerpen vzw)

Petite web app gratuite : les élèves voient leurs devoirs et toetsen de la semaine (tirés de leur agenda Smartschool), avec le temps à prévoir, et cochent ce qu'ils ont commencé ou fini. La coordinatrice suit la progression du groupe.

> ⚠️ **Données de mineurs.** Aucun nom d'élève, lien ICS ou code ne doit se trouver dans Git ni dans le code envoyé au navigateur. `leerlingen.local.json`, `.env` et tout fichier `.ics` sont ignorés par Git.

## Prérequis
- Node.js 20 ou plus récent
- Un compte Netlify (plan gratuit)

## Installation locale
```bash
npm install
cp .env.example .env    # puis remplir les valeurs (voir plus bas)
npm run dev             # lance `netlify dev` sur http://localhost:8888
```

## Tester
```bash
npm test            # tests unitaires
npm run typecheck   # vérification TypeScript
```

## Structure
| Dossier | Rôle |
|---|---|
| `src/` | Site (Preact), envoyé au navigateur |
| `shared/` | Petites fonctions et types communs (sans aucune donnée sensible) |
| `netlify/functions/` | Serveur (API sous `/api/...`) |
| `config/tijden.json` | Grille de temps (modifiable sans toucher au code) |
| `scripts/` | Upload des élèves, création d'un coach, suppression totale |
| `tests/` | Tests unitaires (avec un faux agenda inventé) |

## Changer la grille de temps
Tout est dans `config/tijden.json`. Après une modification, lance `npm test` pour vérifier que rien n'est cassé.
- `plafondPerDag` : maximum de minutes par jour (90). Si un jour dépasse, des séances sont avancées vers des jours libres d'avant, jamais plus tôt que `maxDagenVooruit` jours avant l'échéance ni avant le jour où la tâche est apparue.
- `types` : pour chaque type, `minuten` (temps de base), `sessies` (nombre de séances), `venster` (sur combien de jours avant l'échéance, la dernière séance étant toujours la veille), `modus` :
  - `toets` : la toets apparaît le jour même (« Op school ») et des séances « Studeren voor toets » sont ajoutées avant ;
  - `werk` : le travail lui-même est placé avant l'échéance (en une ou plusieurs parties).
- `typeAliassen` : valeur de « Opdrachttype: » dans Smartschool (en minuscules) → type. Une valeur inconnue devient « Taak ». Une kleine/grote toets pendant une période « evaluatie(s) » devient « Examen ».
- `coefficienten` : multiplicateur par matière (les autres : × 1). Le total est arrondi à 5 min, puis réparti en séances de 5 min en 5 min.
- `stappen` : petit conseil affiché pour chaque séance, selon le nombre de séances.

Les séances ont un identifiant stable : UID Smartschool + `#numéro`. Si tu changes le nombre de séances d'un type, les statuts déjà cochés pour ces séances peuvent ne plus correspondre : fais-le plutôt entre deux périodes.

## Déployer
Ne jamais déployer sans le vouloir : chaque mise en ligne en production coûte 15 crédits (300/mois sur le plan gratuit).

**Garde-fou :** `netlify.toml` contient une règle `ignore`. Netlify **saute** tous les builds, sauf si le message du dernier commit contient `[deploy]`. Pousser du code sur `main` ne coûte donc rien. Pour mettre en ligne :
```bash
git commit --allow-empty -m "Mise en ligne [deploy]"
git push
```

_(Les sections « Ajouter un élève », « Ajouter un coach / changer un code », « Changer la grille » et « Tout supprimer en fin d'année » seront complétées aux étapes suivantes.)_

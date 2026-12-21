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

## Les secrets (`.env` en local, variables d'environnement sur Netlify)
| Variable | Rôle |
|---|---|
| `SESSION_SECRET` | Longue clé aléatoire qui signe les connexions (48 caractères ou plus). La changer déconnecte **tout le monde**. |
| `COACHES` | Liste JSON des coachs : `[{"voornaam":"…","achternaam":"…","codeHash":"scrypt$…"}]`. Jamais de code en clair. |

En local, `netlify dev` lit `.env` automatiquement. Sur Netlify : **Project configuration → Environment variables → Add a variable**, avec le scope « Functions ». Une variable modifiée n'est prise en compte qu'à la **prochaine mise en ligne**.

## Ajouter ou modifier des élèves
1. Complète `leerlingen.local.json` à la racine du projet. Ce fichier n'est **jamais** envoyé sur Git.
   ```json
   [
     { "id": "L030", "voornaam": "…", "achternaam": "…", "code": "1234", "icsUrl": "https://….smartschool.be/…", "groep": "3e jaar" }
   ]
   ```
   - `id` : identifiant court et unique (lettres, chiffres, `-`, `_`). **Ne le change jamais** pour un élève : les coches sont liées à cet id.
   - `code` : 4 chiffres. `groep` : facultatif.
   - `icsUrl` : le lien d'abonnement à l'agenda Smartschool de l'élève (`webcal://` est accepté).
2. Vérifie le fichier : `node scripts/upload-leerlingen.mjs --essai`
3. Envoie-le :
   - en local (pour `netlify dev`) : `node scripts/upload-leerlingen.mjs`
   - en production : `node scripts/upload-leerlingen.mjs --prod` (voir ci-dessous)

Le script remplace chaque code par un hash (scrypt + sel) et envoie toute la liste dans le store privé `config`. Les liens ICS ne vont jamais vers le navigateur.
- **Changer un code** : modifie-le dans le fichier et relance le script. Ce seul élève devra se reconnecter sur son téléphone, les autres restent connectés.
- **Retirer un élève** : enlève sa ligne et relance le script. Il ne peut plus se connecter. Ses coches restent jusqu'au grand nettoyage de fin d'année.
- La connexion ne tient pas compte des majuscules, des accents, des tirets ni des espaces : « el-amrani » = « El Amrani ».

### Envoyer en production
Il faut deux valeurs, à mettre dans ton terminal, pas dans un fichier du projet :
- `NETLIFY_SITE_ID` : Netlify → **Project configuration → General → Project ID**. Tu peux aussi lancer une fois `npx netlify link`.
- `NETLIFY_AUTH_TOKEN` : Netlify → avatar → **User settings → Applications → Personal access tokens → New access token**. Ce jeton donne accès à ton compte : ne le partage pas, et supprime-le quand tu n'en as plus besoin.
```bash
NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… node scripts/upload-leerlingen.mjs --prod
```

## Ajouter un coach ou changer son code
```bash
node scripts/hash-coach.mjs --env
```
Le script demande voornaam, achternaam et code (masqué). Il met à jour `.env` (et y crée `SESSION_SECRET` s'il manque), puis affiche la valeur complète de `COACHES`. Copie-la dans la variable `COACHES` sur Netlify, à la place de l'ancienne. Un coach qui existe déjà (même nom) est remplacé, et ses sessions ouvertes sont fermées. Pour **retirer** un coach, enlève son entrée de la liste JSON. Le compte coach utilise le même écran de connexion que les élèves.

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

## Comment ça marche (serveur)
| Route | Qui | Rôle |
|---|---|---|
| `POST /api/login` | tous | Connexion élève ou coach → jeton signé (90 jours) |
| `GET /api/ik` | connecté | Vérifie un jeton gardé sur le téléphone |
| `GET /api/week?start=AAAA-MM-JJ` | élève | Tâches de la semaine, temps, statuts, prochaine bijles, vacances |
| `POST /api/status` | élève | Enregistre Te doen / Bezig / Klaar et « hulp nodig » |
| `GET /api/coach?start=…[&formaat=csv]` | coach uniquement | Vue du groupe (et export CSV) |

**Stockage (Netlify Blobs, privé) :**
| Store | Clé | Contenu |
|---|---|---|
| `config` | `leerlingen` | Liste des élèves : codes hachés, liens ICS |
| `ics-cache` | `<id élève>` | Dernière lecture de l'agenda, **déjà nettoyée** (jamais l'ICS brut), + date où chaque tâche est apparue |
| `status` | `<id élève>/<semaine ISO>` | Statut de chaque tâche + journal de tous les changements |
| `snapshots` | `<id élève>/<semaine ISO>` | Copie figée des tâches de la semaine : l'historique reste lisible même si Smartschool change |
| `ratelimit` | hash du nom | Essais de connexion ratés |

- L'agenda est relu au plus une fois par heure par élève. Si Smartschool ne répond pas, l'app montre la dernière copie avec son heure (« Smartschool doet even niet mee »).
- Une coche faite hors ligne et envoyée plus tard n'écrase jamais une coche plus récente.
- « Te laat » = une tâche dont le jour est passé et qui n'est pas « Klaar ». La toets elle-même ne compte pas.

## Déployer
Ne jamais déployer sans le vouloir : chaque mise en ligne en production coûte 15 crédits (300/mois sur le plan gratuit).

**Garde-fou :** `netlify.toml` contient une règle `ignore`. Netlify **saute** tous les builds, sauf si le message du dernier commit contient `[deploy]`. Pousser du code sur `main` ne coûte donc rien. Pour mettre en ligne :
```bash
git commit --allow-empty -m "Mise en ligne [deploy]"
git push
```

_(Les sections « Ajouter un élève », « Ajouter un coach / changer un code », « Changer la grille » et « Tout supprimer en fin d'année » seront complétées aux étapes suivantes.)_

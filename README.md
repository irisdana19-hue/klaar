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
npm run build       # construit le site dans dist/ (comme sur Netlify)
```

## Structure
| Dossier | Rôle |
|---|---|
| `src/` | Site (Preact), envoyé au navigateur |
| `shared/` | Petites fonctions et types communs (sans aucune donnée sensible) |
| `netlify/functions/` | Serveur (API sous `/api/...`) |
| `config/tijden.json` | Grille de temps (modifiable sans toucher au code) |
| `scripts/` | Upload des élèves, cartes à imprimer, création d'un coach, suppression totale |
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
     { "id": "L030", "voornaam": "…", "achternaam": "…", "code": "1234", "icsUrl": "https://….smartschool.be/…", "groep": "3e jaar", "klas": "Zuid - Middel 3" }
   ]
   ```
   - `id` : identifiant court et unique (lettres, chiffres, `-`, `_`). **Ne le change jamais** pour un élève : les coches sont liées à cet id.
   - `code` : 4 chiffres. `groep` (année) et `klas` (classe de la naschoolse begeleiding, ex. « Zuid - Middel 3 ») : facultatifs. `klas` décide quel coach voit l'élève.
   - `icsUrl` : **facultatif**. Le lien d'abonnement à l'agenda Smartschool de l'élève (`webcal://` est accepté). Si tu le laisses vide, l'élève le collera lui-même dans l'app (voir « L'élève relie son agenda »).
2. Vérifie le fichier : `node scripts/upload-leerlingen.mjs --essai`
3. Envoie-le :
   - en local (pour `netlify dev`) : `node scripts/upload-leerlingen.mjs`
   - en production : `node scripts/upload-leerlingen.mjs --prod` (voir ci-dessous)

Le script remplace chaque code par un hash (scrypt + sel) et envoie la liste dans le store privé `config`. Les liens vont dans le store privé `koppelingen` et ne vont jamais vers le navigateur.
- **Un lien que l'élève a collé lui-même n'est jamais remplacé ni effacé par le script**, même si ton fichier contient un autre lien. Le script l'indique (« Liens collés par l'élève, gardés tels quels : … »).
- Un même lien pour deux élèves est refusé, et dans ce cas **rien** n'est envoyé.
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

### Imprimer les cartes des élèves
```bash
node scripts/kaartjes.mjs
```
Le script lit `leerlingen.local.json` et crée **sur ton ordinateur** `kaartjes.local.html`, qui s'ouvre dans le navigateur. Il y a une carte par élève : prénom, nom, code, adresse de l'app avec un QR-code, et les étapes pour relier l'agenda. Imprime avec **Cmd + P** (A4, échelle 100 %, sans en-tête ni pied de page) : 8 cartes par feuille, à découper.
- Seulement quelques élèves (par ex. après un changement de code) : `node scripts/kaartjes.mjs --id=L006,L007`
- Seulement un groupe : `node scripts/kaartjes.mjs --groep="3e jaar"`
- Le fichier contient les codes : il n'est jamais envoyé (ni à Netlify, ni sur Git), mais **supprime-le après l'impression** : `rm kaartjes.local.html`

## Ajouter un coach ou changer son code
```bash
node scripts/hash-coach.mjs --env
```
Le script demande voornaam, achternaam, code (masqué) et **les classes que ce coach peut voir** : il affiche les classes de `leerlingen.local.json` (champ `klas`), tu choisis des numéros (ex. `1,3`) ou `*` pour **tous les élèves** (la coordinatrice). Il met à jour `.env` (et y crée `SESSION_SECRET` s'il manque), affiche la valeur complète de `COACHES` et, sur Mac, la copie déjà dans le presse-papiers.

Colle cette valeur sur Netlify : **Keys and secrets → COACHES → Edit → champ « Live app »**, puis **Save**, puis une **mise en ligne** (`[deploy]`) : une variable modifiée n'agit qu'après.

- **Ton `.env` doit contenir tous les coachs** (le script part de ce qui s'y trouve). Sur un nouvel ordinateur, recopie d'abord la ligne `COACHES=…` actuelle dans `.env`, sinon la nouvelle valeur ne contiendrait que le nouveau coach.
- **Changer les classes d'un coach** : relance le script avec le même nom, appuie sur Entrée pour garder son code, choisis les nouvelles classes.
- Après avoir ajouté ou changé des `klas` dans `leerlingen.local.json`, renvoie le fichier (`upload-leerlingen.mjs --prod`) : sinon le serveur ne les connaît pas.
- **Changer un code** : relance le script avec le même nom et tape le nouveau code ; ses sessions ouvertes sont fermées.
- **Retirer un coach** : enlève son entrée de la ligne `COACHES` (dans `.env` et sur Netlify).
- Un coach sans champ `groepen` voit **tous** les élèves ; avec `groepen`, seulement les élèves dont la `klas` correspond (majuscules et espaces ignorés). Un élève sans `klas` n'est visible que par la coordinatrice. La règle est vérifiée sur le serveur, aussi pour l'export CSV et « Koppeling wissen ».
- Le compte coach utilise le même écran de connexion que les élèves.

## L'élève relie son agenda (« Koppel je Smartschool-agenda »)
Un élève sans lien peut se connecter normalement. Il arrive alors sur un écran qui lui explique quoi faire : Smartschool → Planner → Instellingen → **Planner delen (ICS export)** → copier le lien → le coller dans l'app → « Koppel mijn agenda ».

Le serveur accepte le lien seulement si :
- il commence par `https://` (ou `webcal://`), sur un sous-domaine de `smartschool.be`, avec un chemin qui commence par `/planner/sync/ics/` ;
- Smartschool renvoie vraiment un agenda (les redirections vers un autre site sont refusées) ;
- il n'appartient pas déjà à un autre élève.

Sinon : « Deze link werkt niet. Kopieer hem opnieuw of vraag hulp aan je begeleider. » 10 essais par heure au maximum. Si ça marche : « Gelukt! We vonden x taken voor deze week. », puis Mijn week.

Les liens envoyés avant cette version (dans `config`) sont déplacés automatiquement dans `koppelingen` à la première utilisation : rien à faire.

Le lien est gardé seulement sur le serveur et n'est **plus jamais affiché**, ni à l'élève ni au coach. L'élève peut le remplacer : menu (ses initiales) → « Mijn agenda-link vervangen ».

**Côté coach**, chaque élève a une étiquette :
- **Gekoppeld** : tout va bien ;
- **Link ontbreekt** : l'élève doit encore coller son lien ;
- **Link werkt niet meer** : Smartschool refuse le lien (supprimé, renouvelé…). L'élève voit « Je agenda-link werkt niet meer » avec un bouton pour recommencer. Si Smartschool est seulement en panne, l'étiquette reste « Gekoppeld ».

Le bouton **« Koppeling wissen »** (sur ordinateur pour tous, sur téléphone pour les liens qui ne marchent plus) efface le lien. Les coches et l'historique restent. L'élève devra coller un lien à sa prochaine visite. Si ce lien est encore dans ton `leerlingen.local.json`, il reviendra au prochain envoi du script.

**Tester en local** avec un faux Smartschool : mets `KLAAR_TEST_ICS_PREFIX=http://localhost:8099/planner/sync/ics/` dans `.env`. Cette valeur est ignorée en dehors de `netlify dev` : ne la mets jamais sur Netlify.

## La fiche d'un élève (coach)
Dans la vue du groupe, clique sur le nom d'un élève. La fiche montre :
- **Focusvakken** : le begeleider choisit avec l'élève **3 matières maximum** (« Vakken kiezen »). Tant que rien n'est choisi, l'app propose les matières avec le plus de toetsen, taken et demandes d'aide. Dans la vue du groupe, chaque focusvak a une pastille de couleur pour la semaine choisie.
- **Volgt … de planning?** par focusvak et par semaine (6 dernières semaines) : « volgens planning » = Klaar le jour prévu ou avant ; « op tijd klaar » = Klaar avant la deadline ; « niet begonnen » = deadline passée et toujours « Te doen » ; « hulp ». Vert ≥ 80 %, orange 50–79 %, rouge < 50 %, gris = rien à mesurer. La toets elle-même ne compte pas (elle a lieu à l'école).
- **Opdrachten en toetsen** par matière : « binnenkort » (3 semaines) et « gehad » depuis le début du suivi, avec l'explication du professeur, le statut, le jour où c'est passé à Klaar et les demandes d'aide. Les autres matières sont repliées.
- **Notities** : notes des begeleiders. Tous les begeleiders qui voient l'élève les lisent ; l'élève ne les voit **jamais**. Chacun peut effacer ses propres notes.
- **Punten** : les points des toetsen et taken passées, par matière, avec la moyenne en %, une flèche (mieux / moins bien que les points d'avant) et qui a rempli le point (l'élève ou un begeleider). Le bouton « Punt invullen » sert par exemple pendant la begeleiding, avec l'app Smartschool de l'élève.
- **Rapport** : le % par matière pour les rapports Kerst, Pasen et Juni, rempli par un begeleider.
- **Samenvatting semester 1** : par matière, ce que l'élève a reçu de Smartschool du 1er septembre au 31 décembre (pas de coches pour cette période).

**Points (élève)** : dans « Mijn week », après une toets, un message « Heb je je punt al? » apparaît (3 semaines). L'élève remplit son point (ex. 14,5 / 20) ou tape « Geen punt ». Menu (rond avec les initiales) → « Mijn punten » : tous ses points, la moyenne par matière et son rapport. Dans la vue du groupe, un élève avec un point sous 50 % (30 derniers jours) a le signal « Laag punt ». Les points ne viennent jamais de Smartschool automatiquement : impossible avec le lien d'agenda. Pense à informer les parents que la vzw garde ces points pour la begeleiding.

**« Per vak »** (bouton dans la vue du groupe) : pour la klas du coach, tout ce qui arrive dans les 3 prochaines semaines, par matière. Une même toets chez plusieurs élèves n'apparaît qu'une fois, avec la liste des élèves, qui étudie déjà et qui a demandé de l'aide. Filtre « Focusvakken » (par défaut) ou « Alle vakken ». Utile pour préparer du matériel.

Le suivi (coches) compte à partir du **1er janvier** (semestre 2). Un coach ne voit que les fiches de sa klas ; le serveur le vérifie.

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
| `POST /api/koppel` | élève | Contrôle et enregistre le lien de son agenda Smartschool |
| `GET /api/coach?start=…[&formaat=csv]` | coach uniquement | Vue du groupe (et export CSV) |
| `POST /api/coach/koppeling` | coach uniquement | Efface le lien agenda d'un élève |
| `GET /api/coach/leerling?id=…` | coach uniquement | Fiche d'un élève (focusvakken, suivi, devoirs par matière, semestre 1) |
| `POST /api/coach/focus` | coach uniquement | Enregistre les focusvakken d'un élève (max. 3) |
| `GET /api/coach/vakken` | coach uniquement | « Per vak » : ce qui arrive dans les 3 semaines, par matière, avec les élèves |
| `POST /api/coach/punt` | coach uniquement | Point d'une toets ou point de rapport (élèves de sa klas) |
| `POST /api/coach/notitie` | coach uniquement | Ajouter ou effacer une note |
| `GET/POST /api/punten` | élève | Ses propres points : lire, remplir, effacer, « geen punt » |

**Stockage (Netlify Blobs, privé) :**
| Store | Clé | Contenu |
|---|---|---|
| `config` | `leerlingen` | Liste des élèves : codes hachés (sans liens) |
| `koppelingen` | `leerling/<id>`, `link/<hash>` | Lien agenda de chaque élève (origine : élève ou script, dernier contrôle) + index pour refuser les doublons |
| `ics-cache` | `<id élève>` | Dernière lecture de l'agenda, **déjà nettoyée** (jamais l'ICS brut), + date où chaque tâche est apparue |
| `status` | `<id élève>/<semaine ISO>` | Statut de chaque tâche + journal de tous les changements |
| `snapshots` | `<id élève>/<semaine ISO>` | Copie figée des tâches de la semaine : l'historique reste lisible même si Smartschool change |
| `ratelimit` | hash du nom | Essais de connexion ratés |
| `archief` | `<id élève>` | Toutes les tâches vues dans Smartschool (≈ 400 jours) : l'historique reste même quand Smartschool ne les envoie plus |
| `begeleiding` | `focus/<id élève>`, `notities/<id élève>` | Focusvakken choisis par un begeleider (qui, quand) ; notes des begeleiders |
| `punten` | `<id élève>` | Points des toetsen (qui les a remplis), « geen punt », points de rapport |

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

### Première mise en ligne (à faire une seule fois, dans cet ordre)
1. **Variables d'environnement sur Netlify** (Project configuration → Environment variables → Add a variable → « Add a single variable ») :
   - `SESSION_SECRET` : la valeur de ton `.env`. Coche « Contains secret values ».
   - `COACHES` : la valeur de ton `.env` (créée par `node scripts/hash-coach.mjs --env`).
   - Scope : au moins « Functions ». Contexte : « Same value for all deploy contexts ».
2. **Envoyer les élèves en production** : `NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… node scripts/upload-leerlingen.mjs --prod` (voir « Envoyer en production »).
3. **Mettre en ligne** avec un commit `[deploy]` (voir ci-dessus).
4. **Vérifier** sur l'adresse `https://….netlify.app` : connexion d'un élève, puis connexion coach → `/coach`.

Sans `SESSION_SECRET`, la connexion refuse tout le monde (erreur serveur) : c'est voulu.

### Installer l'app sur un téléphone
Ouvre l'adresse dans le navigateur du téléphone, puis :
- **iPhone (Safari)** : bouton Partager → « Sur l'écran d'accueil ».
- **Android (Chrome)** : menu ⋮ → « Ajouter à l'écran d'accueil » / « Installer l'application ».

L'élève reste connecté 90 jours sur ce téléphone. « Afmelden » (menu avec ses initiales) efface tout ce qui est gardé sur le téléphone.

## Tout supprimer en fin d'année
À faire quand l'année scolaire est finie (ou si la vzw arrête d'utiliser l'app). Si tu veux garder un bilan, exporte d'abord les CSV utiles depuis la vue coach (bouton « Exporter (CSV) », une semaine à la fois).

1. **Voir ce qui va être supprimé** (rien n'est effacé) :
   ```bash
   NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… node scripts/supprimer-tout.mjs --prod --essai
   ```
2. **Tout supprimer** : liste des élèves (codes hachés), liens agenda, agendas en cache, coches et journal, historique des semaines et archive des tâches, focusvakken, essais de connexion. Le script demande de taper « oui », supprime, puis relit chaque store pour vérifier qu'il est vide. **Il n'y a pas de corbeille.**
   ```bash
   NETLIFY_SITE_ID=… NETLIFY_AUTH_TOKEN=… node scripts/supprimer-tout.mjs --prod
   ```
3. **Sur Netlify** : remplace `SESSION_SECRET` par une nouvelle valeur (tous les téléphones sont déconnectés à la prochaine mise en ligne). Retire de `COACHES` les coachs qui partent.
4. **Sur ton ordinateur** : supprime `leerlingen.local.json` et les données de test locales :
   ```bash
   rm leerlingen.local.json
   node scripts/supprimer-tout.mjs
   ```
5. **Jeton Netlify** : supprime ton « Personal access token » s'il ne sert plus (User settings → Applications).

Pour **une nouvelle année**, reprends simplement « Ajouter ou modifier des élèves » avec la nouvelle liste.

Variante : `--garder-eleves` efface les coches, l'historique et les caches mais garde la liste des élèves, leurs liens agenda et leurs focusvakken, notes et points (utile pour repartir à zéro en cours d'année). Sans `--prod`, le script agit sur les données locales de `netlify dev`.

## Pas encore dans cette version
Temps réellement passé, tâches ajoutées à la main, notes des begeleiders (phase 4), messages avec l'élève, page parents. Le modèle de données leur laisse de la place (par exemple `minutenBesteed` dans un statut), mais rien n'est affiché.

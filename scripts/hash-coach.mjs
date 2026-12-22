#!/usr/bin/env node
// Crée ou met à jour un compte coach. Le code n'est jamais écrit : seulement son hash.
//
//   node scripts/hash-coach.mjs          → affiche la valeur de COACHES à copier dans Netlify
//   node scripts/hash-coach.mjs --env    → met aussi à jour le fichier .env local
//                                          (et y crée SESSION_SECRET s'il manque)
// Pour chaque coach, on choisit les classes (champ « klas ») qu'il voit (* = tous : la coordinatrice).
// Relancer avec le même nom permet de changer ses classes sans changer son code.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { hashCode, isGeldigeCode, naamSleutel } from '../netlify/functions/lib/naam-en-code.mjs';

const ecrireEnv = process.argv.includes('--env');

// Questions : dans un terminal, le code est masqué (*) ; sinon lecture ligne par ligne.
const tty = !!process.stdin.isTTY;
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
let muet = false;
if (tty) {
  const ecrire = rl._writeToOutput.bind(rl);
  rl._writeToOutput = (s) => (muet ? (/[\r\n]/.test(s) ? ecrire('\n') : ecrire('*')) : ecrire(s));
}
const lignes = tty ? null : rl[Symbol.asyncIterator]();
async function demander(question, cache = false) {
  if (!tty) {
    process.stdout.write(question + '\n');
    return String((await lignes.next()).value ?? '').trim();
  }
  return new Promise((ok) => {
    rl.question(question, (r) => {
      muet = false;
      ok(r.trim());
    });
    muet = cache;
  });
}

const voornaam = await demander('Voornaam du coach : ');
const achternaam = await demander('Achternaam du coach : ');
if (!naamSleutel(voornaam) || !naamSleutel(achternaam)) {
  rl.close();
  console.error('✗ Nom incomplet.');
  process.exit(1);
}

// Part des coachs déjà présents dans .env (s'il existe) et remplace celui qui a le même nom.
let env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const actuel = env.match(/^COACHES=(.*)$/m)?.[1] ?? '';
let coaches = [];
try {
  coaches = actuel ? JSON.parse(actuel.replace(/^'(.*)'$/, '$1')) : [];
} catch {
  console.warn('⚠ COACHES dans .env illisible : on repart d\'une liste vide.');
}
const cle = `${naamSleutel(voornaam)}|${naamSleutel(achternaam)}`;
const ancien = coaches.find((c) => `${naamSleutel(c.voornaam)}|${naamSleutel(c.achternaam)}` === cle);
if (ancien) console.log(`(${ancien.voornaam} ${ancien.achternaam} existe déjà : on le modifie.)`);

const code = await demander(ancien ? 'Nouveau code (4 chiffres, ou Entrée pour garder le code actuel) : ' : 'Code (4 chiffres) : ', true);
if (code && !isGeldigeCode(code)) {
  rl.close();
  console.error('✗ Le code doit avoir exactement 4 chiffres.');
  process.exit(1);
}
if (!code && !ancien) {
  rl.close();
  console.error('✗ Un nouveau coach a besoin d\'un code.');
  process.exit(1);
}

// Classes (champ « klas ») de leerlingen.local.json, pour choisir par numéro.
const groepen = [];
if (existsSync('leerlingen.local.json')) {
  try {
    const parGroupe = new Map();
    for (const e of JSON.parse(readFileSync('leerlingen.local.json', 'utf8'))) {
      const g = String(e?.klas ?? '').trim().replace(/\s+/g, ' ');
      if (!g) continue;
      const k = g.toLocaleLowerCase('nl');
      if (!parGroupe.has(k)) parGroupe.set(k, { nom: g, n: 0 });
      parGroupe.get(k).n++;
    }
    groepen.push(...[...parGroupe.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'nl', { numeric: true })));
  } catch {
    console.warn('⚠ leerlingen.local.json illisible : tape les noms des groupes.');
  }
}
const decrire = (c) => (Array.isArray(c?.groepen) ? (c.groepen.length ? c.groepen.join(', ') : 'aucun élève') : 'TOUS les élèves');
if (groepen.length) {
  console.log('\nClasses (« klas ») dans leerlingen.local.json :');
  groepen.forEach((g, i) => console.log(`  ${i + 1}) ${g.nom} (${g.n} élève${g.n > 1 ? 's' : ''})`));
}
const reponse = await demander(
  '\nQuelles classes ce coach peut-il voir ? ' +
    (groepen.length ? 'Numéros séparés par des virgules (ex. 1,3), ' : 'Noms de classes séparés par des virgules, ') +
    'ou * pour TOUS les élèves' +
    (ancien ? ` (Entrée = garder : ${decrire(ancien)})` : '') +
    ' : '
);
rl.close();

let zicht; // undefined = tous les élèves ; sinon liste de groupes
if (!reponse) {
  if (!ancien) {
    console.error('✗ Réponds avec des numéros, des noms de groupes ou *.');
    process.exit(1);
  }
  zicht = ancien.groepen;
} else if (reponse.trim() === '*') {
  zicht = undefined;
} else {
  zicht = [];
  for (const deel of reponse.split(',').map((x) => x.trim()).filter(Boolean)) {
    if (/^\d+$/.test(deel) && groepen.length) {
      const g = groepen[Number(deel) - 1];
      if (!g) {
        console.error(`✗ Pas de classe numéro ${deel}.`);
        process.exit(1);
      }
      zicht.push(g.nom);
    } else {
      if (groepen.length && !groepen.some((g) => g.nom.toLocaleLowerCase('nl') === deel.toLocaleLowerCase('nl'))) {
        console.warn(`⚠ « ${deel} » n'existe pas (encore) dans leerlingen.local.json.`);
      }
      zicht.push(deel);
    }
  }
  zicht = [...new Set(zicht)];
}

coaches = coaches.filter((c) => c !== ancien);
const nouveau = {
  voornaam: ancien?.voornaam ?? voornaam,
  achternaam: ancien?.achternaam ?? achternaam,
  codeHash: code ? await hashCode(code) : ancien.codeHash,
};
// Nouveau code = nouvelle version : les sessions ouvertes de ce coach sont fermées.
const tv = ancien ? (code ? (ancien.tv ?? 0) + 1 : ancien.tv) : undefined;
if (tv) nouveau.tv = tv;
if (zicht !== undefined) nouveau.groepen = zicht;
coaches.push(nouveau);
const valeur = JSON.stringify(coaches);

if (ecrireEnv) {
  env = /^COACHES=/m.test(env) ? env.replace(/^COACHES=.*$/m, () => `COACHES=${valeur}`) : env + (env && !env.endsWith('\n') ? '\n' : '') + `COACHES=${valeur}\n`;
  if (!/^SESSION_SECRET=.{32,}$/m.test(env)) {
    const secret = randomBytes(48).toString('base64url');
    env = /^SESSION_SECRET=/m.test(env) ? env.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`) : `SESSION_SECRET=${secret}\n` + env;
    console.log('✓ SESSION_SECRET créé dans .env');
  }
  writeFileSync('.env', env, { mode: 0o600 });
  console.log(`✓ .env mis à jour (${coaches.length} coach(s)).`);
}
console.log('\nCoachs :');
for (const c of coaches) console.log(`  • ${c.voornaam} ${c.achternaam} : ${decrire(c)}`);
console.log('\nValeur de COACHES (à copier dans Netlify → Keys and secrets → COACHES → Live app) :\n');
console.log(valeur + '\n');
if (process.platform === 'darwin') {
  const { execFileSync } = await import('node:child_process');
  try {
    execFileSync('pbcopy', { input: valeur });
    console.log('✓ Cette valeur est déjà copiée : colle-la dans Netlify avec Cmd + V.');
  } catch {}
}

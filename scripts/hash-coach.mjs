#!/usr/bin/env node
// Crée ou met à jour un compte coach. Le code n'est jamais écrit : seulement son hash.
//
//   node scripts/hash-coach.mjs          → affiche la valeur de COACHES à copier dans Netlify
//   node scripts/hash-coach.mjs --env    → met aussi à jour le fichier .env local
//                                          (et y crée SESSION_SECRET s'il manque)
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
const code = await demander('Code (4 chiffres) : ', true);
rl.close();

if (!naamSleutel(voornaam) || !naamSleutel(achternaam)) {
  console.error('✗ Nom incomplet.');
  process.exit(1);
}
if (!isGeldigeCode(code)) {
  console.error('✗ Le code doit avoir exactement 4 chiffres.');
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
coaches = coaches.filter((c) => c !== ancien);
// Nouveau code = nouvelle version : les sessions ouvertes de ce coach sont fermées.
coaches.push({ voornaam, achternaam, codeHash: await hashCode(code), ...(ancien ? { tv: (ancien.tv ?? 0) + 1 } : {}) });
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
console.log('\nValeur de COACHES (à copier dans Netlify → Environment variables) :\n');
console.log(valeur + '\n');

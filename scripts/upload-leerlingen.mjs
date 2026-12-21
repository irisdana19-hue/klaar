#!/usr/bin/env node
// Envoie la liste des élèves dans le store privé « config » (clé « leerlingen »).
// Les codes sont remplacés par un hash (scrypt + sel). Les liens ICS restent côté serveur.
//
//   node scripts/upload-leerlingen.mjs            → local (netlify dev)
//   node scripts/upload-leerlingen.mjs --prod     → production (voir README)
//   options : --fichier=chemin.json   --essai (vérifie sans rien envoyer)
import { readFileSync } from 'node:fs';
import { confirmer, ouvrir } from './lib/blobs.mjs';
import { controleerCode, hashCode, isGeldigeCode, naamSleutel } from '../netlify/functions/lib/naam-en-code.mjs';

const args = process.argv.slice(2);
const prod = args.includes('--prod');
const essai = args.includes('--essai');
const fichier = args.find((a) => a.startsWith('--fichier='))?.split('=')[1] ?? 'leerlingen.local.json';

function erreur(msg) {
  console.error('✗ ' + msg);
  process.exit(1);
}

let brut;
try {
  brut = JSON.parse(readFileSync(fichier, 'utf8'));
} catch (e) {
  erreur(`Impossible de lire ${fichier} : ${e.message}`);
}
if (!Array.isArray(brut)) erreur(`${fichier} doit contenir une liste [ {...}, ... ].`);

// ---- Vérifications ----
const problemes = [];
const ids = new Set();
const parNomEtCode = new Map();
const eleves = brut.map((e, i) => {
  const ligne = `élément ${i + 1}${e?.id ? ` (${e.id})` : ''}`;
  const id = String(e?.id ?? '').trim();
  const voornaam = String(e?.voornaam ?? '').trim();
  const achternaam = String(e?.achternaam ?? '').trim();
  const code = String(e?.code ?? '').trim();
  let icsUrl = String(e?.icsUrl ?? '').trim().replace(/^webcals?:\/\//i, 'https://');
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(id)) problemes.push(`${ligne} : id manquant ou invalide (lettres, chiffres, - ou _).`);
  else if (ids.has(id)) problemes.push(`${ligne} : id en double.`);
  ids.add(id);
  if (!naamSleutel(voornaam) || !naamSleutel(achternaam)) problemes.push(`${ligne} : voornaam ou achternaam manquant.`);
  if (!isGeldigeCode(code)) problemes.push(`${ligne} : le code doit avoir exactement 4 chiffres.`);
  let url;
  try {
    url = new URL(icsUrl);
  } catch {}
  if (!url || url.protocol !== 'https:') problemes.push(`${ligne} : icsUrl doit être un lien https:// (ou webcal://).`);
  else if (!url.hostname.endsWith('.smartschool.be')) console.warn(`⚠ ${ligne} : le lien ICS n'est pas sur smartschool.be.`);
  const cle = `${naamSleutel(voornaam)}|${naamSleutel(achternaam)}`;
  if (parNomEtCode.has(cle + '#' + code)) problemes.push(`${ligne} : même nom et même code qu'un autre élève (connexion impossible à distinguer).`);
  parNomEtCode.set(cle + '#' + code, id);
  const groep = e?.groep ? String(e.groep).trim().slice(0, 40) : undefined;
  return { id, voornaam, achternaam, naamSleutel: cle, code, icsUrl, groep };
});
if (problemes.length) erreur('Problèmes dans ' + fichier + ' :\n  - ' + problemes.join('\n  - '));

if (essai) {
  console.log(`✓ ${eleves.length} élèves valides. (--essai : rien n'a été envoyé)`);
  process.exit(0);
}

// ---- Envoi ----
const blobs = await ouvrir({ prod });
try {
  if (prod && !(await confirmer(`Écrire ${eleves.length} élèves en ${blobs.ou} ? Tape « oui » : `))) erreur('Annulé.');
  const store = blobs.store('config');
  const avant = /** @type {any[]} */ ((await store.get('leerlingen', { type: 'json' })) ?? []);
  const ancien = new Map(avant.map((l) => [l.id, l]));

  let nouveaux = 0;
  let codesChanges = 0;
  const liste = [];
  for (const e of eleves) {
    const a = ancien.get(e.id);
    let codeHash;
    let tokenVersie;
    if (a && (await controleerCode(e.code, a.codeHash))) {
      codeHash = a.codeHash; // même code : on garde le hash et les sessions ouvertes
      tokenVersie = a.tokenVersie ?? 0;
    } else {
      codeHash = await hashCode(e.code);
      tokenVersie = a ? (a.tokenVersie ?? 0) + 1 : 0; // code changé : les téléphones devront se reconnecter
      if (a) codesChanges++;
      else nouveaux++;
    }
    const { code: _c, ...reste } = e;
    liste.push({ ...reste, codeHash, tokenVersie });
  }
  await store.setJSON('leerlingen', liste);

  const retires = avant.filter((a) => !ids.has(a.id)).map((a) => a.id);
  console.log(`✓ ${liste.length} élèves envoyés en ${blobs.ou}.`);
  console.log(`  ${nouveaux} nouveau(x), ${codesChanges} code(s) changé(s)${retires.length ? `, retirés : ${retires.join(', ')}` : ''}.`);
  if (!prod) console.log('  (Redémarre `npm run dev` s\'il tournait déjà.)');
} finally {
  await blobs.fermer();
}

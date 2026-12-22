#!/usr/bin/env node
// Envoie la liste des élèves dans le store privé « config » (clé « leerlingen »).
// Les codes sont remplacés par un hash (scrypt + sel).
// Les liens ICS (facultatifs) vont dans le store privé « koppelingen » et restent côté serveur.
// Un lien que l'élève a collé lui-même dans l'app n'est JAMAIS remplacé ni effacé par ce script.
//
//   node scripts/upload-leerlingen.mjs            → local (netlify dev)
//   node scripts/upload-leerlingen.mjs --prod     → production (voir README)
//   options : --fichier=chemin.json   --essai (vérifie sans rien envoyer)
import { readFileSync } from 'node:fs';
import { confirmer, ouvrir } from './lib/blobs.mjs';
import { controleerCode, hashCode, isGeldigeCode, naamSleutel } from '../netlify/functions/lib/naam-en-code.mjs';
import { beslisUpload, bewaarKoppeling, controleerLink, eigenaarVan, leesFiche } from '../netlify/functions/lib/link.mjs';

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
const urls = new Map();
const eleves = brut.map((e, i) => {
  const ligne = `élément ${i + 1}${e?.id ? ` (${e.id})` : ''}`;
  const id = String(e?.id ?? '').trim();
  const voornaam = String(e?.voornaam ?? '').trim();
  const achternaam = String(e?.achternaam ?? '').trim();
  const code = String(e?.code ?? '').trim();
  const brutUrl = String(e?.icsUrl ?? '').trim();
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(id)) problemes.push(`${ligne} : id manquant ou invalide (lettres, chiffres, - ou _).`);
  else if (ids.has(id)) problemes.push(`${ligne} : id en double.`);
  ids.add(id);
  if (!naamSleutel(voornaam) || !naamSleutel(achternaam)) problemes.push(`${ligne} : voornaam ou achternaam manquant.`);
  if (!isGeldigeCode(code)) problemes.push(`${ligne} : le code doit avoir exactement 4 chiffres.`);
  let icsUrl;
  if (brutUrl) {
    // Lien de test (faux Smartschool) accepté seulement en local.
    const c = controleerLink(brutUrl, { testPrefix: prod ? undefined : process.env.KLAAR_TEST_ICS_PREFIX });
    if (!c.ok) problemes.push(`${ligne} : icsUrl invalide (https://….smartschool.be/planner/sync/ics/… attendu).`);
    else if (urls.has(c.url)) problemes.push(`${ligne} : même icsUrl que ${urls.get(c.url)}.`);
    else {
      icsUrl = c.url;
      urls.set(c.url, id);
    }
  }
  const cle = `${naamSleutel(voornaam)}|${naamSleutel(achternaam)}`;
  if (parNomEtCode.has(cle + '#' + code)) problemes.push(`${ligne} : même nom et même code qu'un autre élève (connexion impossible à distinguer).`);
  parNomEtCode.set(cle + '#' + code, id);
  const groep = e?.groep ? String(e.groep).trim().slice(0, 40) : undefined;
  const klas = e?.klas ? String(e.klas).trim().replace(/\s+/g, ' ').slice(0, 60) : undefined;
  return { id, voornaam, achternaam, naamSleutel: cle, code, icsUrl, groep, klas };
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
  const kstore = blobs.store('koppelingen');
  const avant = /** @type {any[]} */ ((await store.get('leerlingen', { type: 'json' })) ?? []);
  const ancien = new Map(avant.map((l) => [l.id, l]));

  // Anciennes listes : le lien était dans « config ». On le déplace (une fois) dans « koppelingen ».
  for (const a of avant) {
    if (a.icsUrl && !(await leesFiche(kstore, a.id))) await bewaarKoppeling(kstore, a.id, a.icsUrl, 'upload');
  }

  // Liens : on décide tout AVANT d'écrire quoi que ce soit.
  const aEcrire = [];
  const gardes = [];
  let inchanges = 0;
  const conflits = [];
  for (const e of eleves) {
    if (!e.icsUrl) continue; // pas de lien dans le fichier : on ne touche à rien
    const decision = beslisUpload(await leesFiche(kstore, e.id), e.icsUrl);
    if (decision === 'leerling-behouden') gardes.push(e.id);
    else if (decision === 'zelfde') inchanges++;
    else {
      const eigenaar = await eigenaarVan(kstore, e.icsUrl);
      if (eigenaar && eigenaar !== e.id) conflits.push(`${e.id} : ce lien appartient déjà à ${eigenaar}.`);
      else aEcrire.push(e);
    }
  }
  if (conflits.length) erreur('Rien n’a été envoyé. Liens en double :\n  - ' + conflits.join('\n  - '));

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
    const { code: _c, icsUrl: _u, ...reste } = e; // le lien ne va jamais dans « config »
    liste.push({ ...reste, codeHash, tokenVersie });
  }
  await store.setJSON('leerlingen', liste);
  for (const e of aEcrire) await bewaarKoppeling(kstore, e.id, e.icsUrl, 'upload');

  const retires = avant.filter((a) => !ids.has(a.id)).map((a) => a.id);
  console.log(`✓ ${liste.length} élèves envoyés en ${blobs.ou}.`);
  console.log(`  ${nouveaux} nouveau(x), ${codesChanges} code(s) changé(s)${retires.length ? `, retirés : ${retires.join(', ')}` : ''}.`);
  console.log(`  Liens agenda : ${aEcrire.length} enregistré(s), ${inchanges} inchangé(s).`);
  if (gardes.length) console.log(`  Liens collés par l'élève, gardés tels quels : ${gardes.join(', ')}.`);
  if (!prod) console.log('  (Redémarre `npm run dev` s\'il tournait déjà.)');
} finally {
  await blobs.fermer();
}

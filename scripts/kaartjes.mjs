#!/usr/bin/env node
// Fabrique une page de cartes à imprimer (une par élève : nom, code, adresse, étapes pour relier l'agenda).
// Tout se passe sur TON ordinateur : le fichier créé contient les codes, il n'est jamais envoyé
// (ni à Netlify, ni sur Git : *.local.html est dans .gitignore).
//
//   node scripts/kaartjes.mjs                       → toutes les cartes
//   options :
//     --id=L006,L007        seulement ces élèves (par ex. après un changement de code)
//     --groep="3e jaar"     seulement ce groupe
//     --fichier=chemin.json (par défaut leerlingen.local.json)
//     --adres=…             autre adresse que klaar-antwerpen.netlify.app (sans QR-code)
import { readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';

const args = process.argv.slice(2);
const optie = (naam) => args.find((a) => a.startsWith(`--${naam}=`))?.slice(naam.length + 3);
const fichier = optie('fichier') ?? 'leerlingen.local.json';
const ids = optie('id')?.split(',').map((s) => s.trim()).filter(Boolean);
const groep = optie('groep');
const STANDAARD = 'klaar-antwerpen.netlify.app';
const adres = (optie('adres') ?? STANDAARD).replace(/^https?:\/\//, '').replace(/\/$/, '');
const uit = 'kaartjes.local.html';

// QR-code vers https://klaar-antwerpen.netlify.app (29×29, calculée une fois, pas de dépendance).
const QR = 'M0 0h7v1h-7zM10 0h1v1h-1zM12 0h1v1h-1zM15 0h6v1h-6zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM9 1h1v1h-1zM11 1h2v1h-2zM17 1h1v1h-1zM20 1h1v1h-1zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h1v1h-1zM14 2h1v1h-1zM16 2h1v1h-1zM18 2h1v1h-1zM20 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h1v1h-1zM10 3h3v1h-3zM17 3h2v1h-2zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM11 4h1v1h-1zM13 4h3v1h-3zM17 4h4v1h-4zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM8 5h1v1h-1zM10 5h1v1h-1zM13 5h3v1h-3zM17 5h1v1h-1zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM8 7h1v1h-1zM11 7h3v1h-3zM15 7h1v1h-1zM18 7h1v1h-1zM0 8h1v1h-1zM2 8h5v1h-5zM11 8h1v1h-1zM14 8h4v1h-4zM20 8h1v1h-1zM22 8h5v1h-5zM2 9h2v1h-2zM12 9h1v1h-1zM16 9h5v1h-5zM22 9h3v1h-3zM28 9h1v1h-1zM0 10h4v1h-4zM5 10h3v1h-3zM10 10h1v1h-1zM12 10h1v1h-1zM15 10h1v1h-1zM17 10h1v1h-1zM21 10h1v1h-1zM23 10h2v1h-2zM0 11h1v1h-1zM8 11h1v1h-1zM11 11h1v1h-1zM14 11h2v1h-2zM18 11h2v1h-2zM21 11h2v1h-2zM24 11h2v1h-2zM27 11h1v1h-1zM1 12h1v1h-1zM5 12h5v1h-5zM15 12h3v1h-3zM20 12h2v1h-2zM25 12h2v1h-2zM1 13h1v1h-1zM7 13h1v1h-1zM9 13h2v1h-2zM13 13h2v1h-2zM16 13h1v1h-1zM18 13h7v1h-7zM28 13h1v1h-1zM2 14h2v1h-2zM5 14h5v1h-5zM12 14h5v1h-5zM20 14h1v1h-1zM22 14h5v1h-5zM2 15h4v1h-4zM9 15h5v1h-5zM15 15h1v1h-1zM20 15h1v1h-1zM24 15h1v1h-1zM27 15h1v1h-1zM0 16h3v1h-3zM4 16h3v1h-3zM9 16h4v1h-4zM14 16h2v1h-2zM17 16h1v1h-1zM25 16h2v1h-2zM0 17h1v1h-1zM2 17h1v1h-1zM4 17h1v1h-1zM8 17h5v1h-5zM16 17h1v1h-1zM19 17h6v1h-6zM26 17h1v1h-1zM28 17h1v1h-1zM0 18h1v1h-1zM2 18h1v1h-1zM6 18h5v1h-5zM12 18h1v1h-1zM15 18h1v1h-1zM20 18h2v1h-2zM24 18h1v1h-1zM26 18h1v1h-1zM0 19h1v1h-1zM3 19h3v1h-3zM8 19h2v1h-2zM11 19h1v1h-1zM14 19h1v1h-1zM16 19h1v1h-1zM18 19h3v1h-3zM23 19h1v1h-1zM27 19h1v1h-1zM0 20h1v1h-1zM3 20h2v1h-2zM6 20h2v1h-2zM17 20h1v1h-1zM20 20h5v1h-5zM26 20h3v1h-3zM8 21h1v1h-1zM12 21h3v1h-3zM17 21h4v1h-4zM24 21h5v1h-5zM0 22h7v1h-7zM9 22h2v1h-2zM12 22h5v1h-5zM19 22h2v1h-2zM22 22h1v1h-1zM24 22h3v1h-3zM0 23h1v1h-1zM6 23h1v1h-1zM8 23h2v1h-2zM13 23h1v1h-1zM15 23h1v1h-1zM18 23h3v1h-3zM24 23h1v1h-1zM28 23h1v1h-1zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM8 24h4v1h-4zM14 24h1v1h-1zM16 24h2v1h-2zM20 24h5v1h-5zM26 24h2v1h-2zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM8 25h1v1h-1zM10 25h1v1h-1zM13 25h1v1h-1zM16 25h3v1h-3zM25 25h4v1h-4zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM8 26h1v1h-1zM15 26h1v1h-1zM18 26h2v1h-2zM21 26h7v1h-7zM0 27h1v1h-1zM6 27h1v1h-1zM9 27h1v1h-1zM12 27h3v1h-3zM16 27h1v1h-1zM19 27h2v1h-2zM22 27h2v1h-2zM25 27h1v1h-1zM27 27h1v1h-1zM0 28h7v1h-7zM8 28h2v1h-2zM11 28h1v1h-1zM13 28h1v1h-1zM15 28h1v1h-1zM17 28h1v1h-1zM19 28h1v1h-1zM21 28h2v1h-2zM26 28h1v1h-1z';

function erreur(msg) {
  console.error('✗ ' + msg);
  process.exit(1);
}

let lijst;
try {
  lijst = JSON.parse(readFileSync(fichier, 'utf8'));
} catch (e) {
  erreur(`Impossible de lire ${fichier} : ${e.message}`);
}
if (!Array.isArray(lijst)) erreur(`${fichier} doit contenir une liste.`);

let eleves = lijst.filter((e) => e && e.id && e.voornaam && e.achternaam && /^\d{4}$/.test(String(e.code ?? '')));
if (eleves.length < lijst.length) console.warn(`⚠ ${lijst.length - eleves.length} élément(s) incomplet(s) ignoré(s). Lance d'abord : node scripts/upload-leerlingen.mjs --essai`);
if (ids) {
  const inconnus = ids.filter((id) => !eleves.some((e) => e.id === id));
  if (inconnus.length) erreur(`id inconnu(s) : ${inconnus.join(', ')}`);
  eleves = eleves.filter((e) => ids.includes(e.id));
}
if (groep) eleves = eleves.filter((e) => String(e.groep ?? '').toLowerCase() === groep.toLowerCase());
if (!eleves.length) erreur('Aucun élève à imprimer.');

const tri = (s) => String(s ?? '').toLocaleLowerCase('nl');
eleves.sort((a, b) => tri(a.groep).localeCompare(tri(b.groep), 'nl') || tri(a.achternaam).localeCompare(tri(b.achternaam), 'nl') || tri(a.voornaam).localeCompare(tri(b.voornaam), 'nl'));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const qr = adres === STANDAARD
  ? `<svg class="qr" viewBox="-2 -2 33 33" role="img" aria-label="QR-code naar ${esc(adres)}"><rect x="-2" y="-2" width="33" height="33" fill="#fff"/><path d="${QR}" fill="#16233A"/></svg>`
  : '';

const kaart = (e) => `
  <article class="kaart">
    <header>
      <div><strong>Naschoolse Begeleiding</strong> <span>Antwerpen vzw</span></div>
      ${e.groep ? `<span class="groep">${esc(e.groep)}</span>` : ''}
    </header>
    <div class="midden">
      <div class="gegevens">
        <p class="titel">Mijn taken</p>
        <p><span class="lbl">Ga naar</span><b class="adres">${esc(adres)}</b></p>
        <p><span class="lbl">Voornaam</span><b>${esc(e.voornaam)}</b></p>
        <p><span class="lbl">Achternaam</span><b>${esc(e.achternaam)}</b></p>
        <p><span class="lbl">Mijn code</span><b class="code">${esc(e.code)}</b></p>
      </div>
      ${qr}
    </div>
    <p class="stappen"><b>De eerste keer:</b> koppel je agenda. Smartschool → Planner → Instellingen → Planner delen (ICS export) → kopieer de link → plak hem in de app.</p>
    <p class="geheim">Je code is geheim. Geef hem aan niemand.</p>
  </article>`;

const html = `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>Kaartjes · Mijn taken (${eleves.length})</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #16233A; background: #F4F7FB; }
  .uitleg { max-width: 190mm; margin: 16px auto; padding: 14px 18px; background: #fff; border: 1px solid #DCE4EE; border-radius: 12px; font-size: 15px; line-height: 1.45; }
  .uitleg strong { color: #1E4B87; }
  .vel { width: 190mm; margin: 0 auto; display: grid; grid-template-columns: 1fr 1fr; }
  .kaart { height: 69mm; padding: 5mm 6mm; background: #fff; border: 1px dashed #9AA8BA; display: flex; flex-direction: column; gap: 2mm; break-inside: avoid; overflow: hidden; }
  header { display: flex; justify-content: space-between; align-items: flex-start; }
  header strong { color: #1E4B87; font-size: 10.5pt; }
  header span { font-size: 8pt; color: #4A5A70; }
  .groep { background: #E8F3F4; color: #1E4B87; border-radius: 99px; padding: 1mm 2.5mm; font-weight: 700; font-size: 8pt !important; }
  .midden { display: flex; gap: 3mm; align-items: center; flex: 1; min-height: 0; }
  .gegevens { flex: 1; min-width: 0; }
  .gegevens p { margin: 0 0 0.8mm; display: flex; align-items: baseline; gap: 2mm; font-size: 10pt; }
  .titel { font-size: 13pt !important; font-weight: 800; color: #1E4B87; margin-bottom: 1.5mm !important; }
  .lbl { width: 18mm; flex: none; color: #4A5A70; font-size: 8.5pt; }
  .gegevens b { overflow-wrap: anywhere; line-height: 1.2; }
  .adres { color: #245C9E; white-space: nowrap; font-size: 9.5pt; }
  .code { font-size: 17pt; letter-spacing: 2mm; color: #1E4B87; line-height: 1 !important; }
  .qr { width: 22mm; height: 22mm; flex: none; }
  .stappen { margin: 0; font-size: 7.5pt; line-height: 1.35; color: #16233A; }
  .geheim { margin: 0; font-size: 7.5pt; color: #8F1D14; font-weight: 600; }
  @media print {
    body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .uitleg { display: none; }
    .vel { width: auto; }
  }
</style>
</head>
<body>
  <div class="uitleg">
    <strong>${eleves.length} kaartje(s).</strong> Afdrukken: <b>Cmd + P</b> (of Ctrl + P) → papier <b>A4</b>, schaal <b>100 %</b>, zonder kop- en voettekst.
    8 kaartjes per blad: knip langs de stippellijnen.<br>
    ⚠️ Dit bestand bevat de codes. Gooi het weg na het afdrukken.
  </div>
  <main class="vel">${eleves.map(kaart).join('')}
  </main>
</body>
</html>
`;

writeFileSync(uit, html);
const pad = path.resolve(uit);
console.log(`✓ ${eleves.length} kaartje(s) in ${uit}`);
console.log('  Druk af met Cmd + P (A4, schaal 100 %). Gooi het bestand daarna weg:');
console.log(`  rm ${uit}`);
if (process.platform === 'darwin') execFile('open', [pad], () => {});

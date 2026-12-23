#!/usr/bin/env node
// Supprime TOUTES les données stockées par l'app (fin d'année scolaire) :
// liste des élèves (codes hachés, liens ICS), agendas en cache, coches, historique, essais de connexion.
//
//   node scripts/supprimer-tout.mjs                 → local (netlify dev)
//   node scripts/supprimer-tout.mjs --prod          → production (voir README)
//   options :
//     --essai          compte ce qui serait supprimé, sans rien supprimer
//     --garder-eleves  garde la liste des élèves et leurs liens agenda : remise à zéro des coches seulement
import { confirmer, ouvrir, STORES } from './lib/blobs.mjs';

const args = process.argv.slice(2);
const prod = args.includes('--prod');
const essai = args.includes('--essai');
const garderEleves = args.includes('--garder-eleves');
const inconnus = args.filter((a) => !['--prod', '--essai', '--garder-eleves'].includes(a));
if (inconnus.length) {
  console.error(`✗ Option inconnue : ${inconnus.join(' ')}`);
  process.exit(1);
}

const cibles = STORES.filter((s) => !(garderEleves && (s === 'config' || s === 'koppelingen' || s === 'begeleiding' || s === 'punten')));

let connexion;
try {
  connexion = await ouvrir({ prod });
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}
const { store, fermer, ou } = connexion;

async function cles(nom) {
  const { blobs } = await store(nom).list();
  return blobs.map((b) => b.key);
}

try {
  console.log(`Données ${ou} :`);
  const parStore = {};
  let total = 0;
  for (const nom of cibles) {
    parStore[nom] = await cles(nom);
    total += parStore[nom].length;
    console.log(`  ${nom.padEnd(10)} ${parStore[nom].length} élément(s)`);
  }
  if (garderEleves) console.log('  (config, koppelingen et begeleiding gardés : les élèves, leurs liens et leurs vakken restent)');

  if (essai || total === 0) {
    console.log(total === 0 ? 'Rien à supprimer.' : 'Mode essai : rien n’a été supprimé.');
  } else {
    console.log(`\n⚠️  ${total} élément(s) vont être supprimés DÉFINITIVEMENT (${ou}). Il n’y a pas de corbeille.`);
    if (!(await confirmer('Tape « oui » pour confirmer : '))) {
      console.log('Annulé. Rien n’a été supprimé.');
    } else {
      for (const nom of cibles) {
        const s = store(nom);
        for (const cle of parStore[nom]) await s.delete(cle);
      }
      // Vérification : relire chaque store.
      let reste = 0;
      for (const nom of cibles) reste += (await cles(nom)).length;
      if (reste) {
        console.error(`✗ Il reste ${reste} élément(s). Relance le script.`);
        process.exitCode = 1;
      } else {
        console.log('✓ Tout est supprimé.');
        if (!garderEleves) {
          console.log('\nÀ faire encore (voir README, « Tout supprimer en fin d’année ») :');
          console.log('  • supprimer leerlingen.local.json de ton ordinateur');
          console.log('  • changer SESSION_SECRET sur Netlify (déconnecte tous les téléphones)');
          console.log('  • supprimer ton jeton NETLIFY_AUTH_TOKEN s’il ne sert plus');
        }
      }
    }
  }
} finally {
  await fermer();
}

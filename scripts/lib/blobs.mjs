// Ouvre les stores Netlify Blobs, en LOCAL (pour `netlify dev`) ou en PRODUCTION (--prod).
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { getStore } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';

const racine = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');

function siteLocal() {
  // Même identifiant que `netlify dev` : celui du site lié, sinon « unlinked ».
  const etat = path.join(racine, '.netlify', 'state.json');
  if (existsSync(etat)) {
    try {
      return JSON.parse(readFileSync(etat, 'utf8')).siteId || 'unlinked';
    } catch {}
  }
  return 'unlinked';
}

export async function confirmer(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const r = (await rl.question(question)).trim().toLowerCase();
  rl.close();
  return r === 'oui' || r === 'ja';
}

/**
 * @param {{ prod: boolean }} opties
 * @returns {Promise<{ store: (nom: string) => import('@netlify/blobs').Store, fermer: () => Promise<void>, ou: string }>}
 */
export async function ouvrir({ prod }) {
  if (prod) {
    const siteID = process.env.NETLIFY_SITE_ID || (existsSync(path.join(racine, '.netlify', 'state.json')) ? siteLocal() : '');
    const token = process.env.NETLIFY_AUTH_TOKEN;
    if (!siteID || siteID === 'unlinked' || !token) {
      throw new Error(
        'Pour la production, il faut NETLIFY_SITE_ID (ou `npx netlify link`) et NETLIFY_AUTH_TOKEN (jeton personnel Netlify). Voir le README.'
      );
    }
    return {
      ou: `PRODUCTION (site ${siteID})`,
      store: (name) => getStore({ name, siteID, token, consistency: 'strong' }),
      fermer: async () => {},
    };
  }
  const token = randomUUID();
  const serveur = new BlobsServer({ directory: path.join(racine, '.netlify', 'blobs-serve'), token });
  const { port } = await serveur.start();
  const siteID = siteLocal();
  return {
    ou: 'LOCAL (netlify dev)',
    store: (name) => getStore({ name, siteID, token, apiURL: `http://localhost:${port}` }),
    fermer: () => serveur.stop(),
  };
}

export const STORES = ['config', 'koppelingen', 'ics-cache', 'status', 'snapshots', 'ratelimit', 'archief', 'begeleiding', 'punten'];

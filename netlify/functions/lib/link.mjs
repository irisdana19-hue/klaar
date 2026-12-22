// Agenda-links van leerlingen: controle + opslag in de store "koppelingen".
// Gedeeld door de serverfuncties en scripts/upload-leerlingen.mjs.
//
// Sleutels in de store "koppelingen":
//   leerling/<id>          → { url, bron: 'leerling' | 'upload', sinds, controle? }  of  { gewist }
//   link/<sha256 van url>  → { leerlingId }   (om een link maar bij één leerling toe te laten)
// De link zelf gaat NOOIT terug naar een browser, ook niet naar de coach.
import { createHash } from 'node:crypto';

export const LINK_MAX = 500;
export const ICS_PAD = '/planner/sync/ics/';
const SMARTSCHOOL_HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+smartschool\.be$/;

/**
 * Controleert een geplakte link. Alleen https op een subdomein van smartschool.be,
 * met een pad dat begint met /planner/sync/ics/. webcal:// wordt https://.
 * `testPrefix` (alleen lokaal, zie testPrefix()) laat een nep-Smartschool toe.
 * @returns {{ ok: true, url: string } | { ok: false, reden: string }}
 */
export function controleerLink(invoer, { testPrefix } = {}) {
  if (typeof invoer !== 'string') return { ok: false, reden: 'leeg' };
  const tekst = invoer.trim();
  if (!tekst) return { ok: false, reden: 'leeg' };
  if (tekst.length > LINK_MAX) return { ok: false, reden: 'te-lang' };
  // Geen spaties, stuurtekens of backslashes; geen ".." (ook niet gecodeerd).
  if (/[\s\\\u0000-\u001f\u007f]/.test(tekst) || /\.\.|%2e/i.test(tekst)) return { ok: false, reden: 'vorm' };

  let url;
  try {
    url = new URL(tekst.replace(/^webcals?:\/\//i, 'https://'));
  } catch {
    return { ok: false, reden: 'vorm' };
  }
  url.hash = '';
  if (url.username || url.password) return { ok: false, reden: 'vorm' };

  if (testPrefix && url.href.startsWith(testPrefix)) return { ok: true, url: url.href };

  if (url.protocol !== 'https:') return { ok: false, reden: 'geen-https' };
  if (url.port !== '') return { ok: false, reden: 'poort' };
  if (!SMARTSCHOOL_HOST.test(url.hostname)) return { ok: false, reden: 'geen-smartschool' };
  if (!url.pathname.startsWith(ICS_PAD) || url.pathname.length <= ICS_PAD.length) return { ok: false, reden: 'pad' };
  return { ok: true, url: url.href };
}

/** Lokaal testen met een nep-Smartschool: alleen onder `netlify dev`, nooit in productie. */
export function testPrefix(env = process.env) {
  return env.NETLIFY_DEV === 'true' && env.KLAAR_TEST_ICS_PREFIX ? env.KLAAR_TEST_ICS_PREFIX : undefined;
}

export const vingerafdruk = (url) => createHash('sha256').update(url).digest('hex');
const kLeerling = (id) => `leerling/${id}`;
const kLink = (url) => `link/${vingerafdruk(url)}`;

/** 'gekoppeld' | 'ontbreekt' | 'werkt-niet' */
export function staatVan(k) {
  if (!k || !k.url) return 'ontbreekt';
  return k.controle && !k.controle.ok ? 'werkt-niet' : 'gekoppeld';
}

/** Ruwe fiche (kan ook { gewist } zijn) of null. */
export async function leesFiche(store, id) {
  return (await store.get(kLeerling(id), { type: 'json' })) ?? null;
}

/** Bij welke leerling hoort deze link al? (alleen als die leerling hem nog echt heeft) */
export async function eigenaarVan(store, url) {
  const r = await store.get(kLink(url), { type: 'json' });
  if (!r?.leerlingId) return null;
  const fiche = await leesFiche(store, r.leerlingId);
  return fiche?.url === url ? r.leerlingId : null;
}

/**
 * Bewaart een link voor een leerling (vervangt de vorige).
 * @returns {Promise<'ok' | 'bezet'>} bezet = de link hoort al bij een andere leerling.
 */
export async function bewaarKoppeling(store, id, url, bron, nu = new Date().toISOString()) {
  const eigenaar = await eigenaarVan(store, url);
  if (eigenaar && eigenaar !== id) return 'bezet';
  const oud = await leesFiche(store, id);
  if (oud?.url && oud.url !== url) await ruimIndexOp(store, id, oud.url);
  await store.setJSON(kLeerling(id), { url, bron, sinds: nu, controle: { ok: true, op: nu } });
  await store.setJSON(kLink(url), { leerlingId: id });
  return 'ok';
}

/** Wist de link van een leerling. De leerling moet daarna opnieuw koppelen. */
export async function wisKoppeling(store, id, nu = new Date().toISOString()) {
  const oud = await leesFiche(store, id);
  if (oud?.url) await ruimIndexOp(store, id, oud.url);
  await store.setJSON(kLeerling(id), { gewist: nu });
}

async function ruimIndexOp(store, id, url) {
  const r = await store.get(kLink(url), { type: 'json' });
  if (r?.leerlingId === id) await store.delete(kLink(url));
}

/** Noteert of de link nog werkt (schrijft alleen als er iets verandert). */
export async function noteerControle(store, id, url, ok, reden, nu = new Date().toISOString()) {
  const fiche = await leesFiche(store, id);
  if (fiche?.url !== url) return; // intussen vervangen of gewist
  if (!!fiche.controle?.ok === ok && (ok || fiche.controle?.reden === reden)) return;
  await store.setJSON(kLeerling(id), { ...fiche, controle: ok ? { ok, op: nu } : { ok, op: nu, reden } });
}

/**
 * Wat doet het uploadscript met de link uit leerlingen.local.json?
 * Een link die de leerling zelf invulde wordt NOOIT overschreven.
 * @returns {'leerling-behouden' | 'zelfde' | 'schrijven'}
 */
export function beslisUpload(fiche, url) {
  if (fiche?.url && fiche.bron === 'leerling') return 'leerling-behouden';
  if (fiche?.url === url) return 'zelfde';
  return 'schrijven';
}

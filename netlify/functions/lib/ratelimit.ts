// Maximaal 5 mislukte pogingen per naam per 15 minuten.
import { createHash } from 'node:crypto';
import { ratelimitStore } from './stores';

export const MAX_POGINGEN = 5;
export const VENSTER_MS = 15 * 60 * 1000;

// De naam zelf komt nooit in een sleutel: alleen een hash.
const sleutel = (naamSleutel: string) => createHash('sha256').update('login|' + naamSleutel).digest('hex');

async function lees(naamSleutel: string, nu: number): Promise<number[]> {
  const ruw = (await ratelimitStore().get(sleutel(naamSleutel), { type: 'json' })) as { mislukt?: number[] } | null;
  return (ruw?.mislukt ?? []).filter((t) => nu - t < VENSTER_MS);
}

export async function isGeblokkeerd(naamSleutel: string, nu = Date.now()): Promise<boolean> {
  return (await lees(naamSleutel, nu)).length >= MAX_POGINGEN;
}

export async function noteerMislukt(naamSleutel: string, nu = Date.now()): Promise<void> {
  const mislukt = [...(await lees(naamSleutel, nu)), nu].slice(-MAX_POGINGEN * 2);
  await ratelimitStore().setJSON(sleutel(naamSleutel), { mislukt });
}

export async function wisPogingen(naamSleutel: string): Promise<void> {
  await ratelimitStore().delete(sleutel(naamSleutel));
}

/**
 * Algemene teller: telt deze poging mee en zegt of ze nog mag (max pogingen per venster).
 * Gebruikt voor het koppelen van een agenda (10 per uur per leerling).
 */
export async function binnenLimiet(soort: string, id: string, max: number, vensterMs: number, nu = Date.now()): Promise<boolean> {
  const k = createHash('sha256').update(soort + '|' + id).digest('hex');
  const ruw = (await ratelimitStore().get(k, { type: 'json' })) as { pogingen?: number[] } | null;
  const pogingen = (ruw?.pogingen ?? []).filter((t) => nu - t < vensterMs);
  if (pogingen.length >= max) return false;
  await ratelimitStore().setJSON(k, { pogingen: [...pogingen, nu] });
  return true;
}

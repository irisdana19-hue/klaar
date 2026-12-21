// Haalt de agenda van een leerling op bij Smartschool, met een cache van 1 uur.
// We bewaren NOOIT de ruwe ICS: alleen wat de parser eruit haalt (zonder namen van leerkrachten).
import { dagInBrussel, plusDagen, type Dag } from '../../../shared/datum';
import { parseIcs, type Agenda } from './ics-parser';
import { icsCacheStore, type Leerling } from './stores';
import { tijden } from './tijden';

export const CACHE_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 5000;
const MAX_GROOTTE = 5 * 1024 * 1024;

export interface CacheItem {
  /** Tijdstip van de laatste geslaagde lezing (ISO). */
  opgehaald: string;
  agenda: Agenda;
  /** Dag waarop elke opdracht (UID) voor het eerst gezien werd. */
  gezien: Record<string, Dag>;
}

export type Bron = 'live' | 'cache' | 'oud';

export interface AgendaResultaat {
  item: CacheItem;
  /** live = net gelezen; cache = minder dan 1 uur oud; oud = Smartschool antwoordde niet. */
  bron: Bron;
}

export class GeenAgenda extends Error {}

/** Leest de ICS bij Smartschool (alleen op de server). */
export async function haalIcs(url: string): Promise<string> {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: 'text/calendar, */*;q=0.5', 'User-Agent': 'Takenapp/1.0' },
    redirect: 'follow',
  });
  if (!r.ok) throw new Error(`Smartschool antwoordde ${r.status}`);
  const lengte = Number(r.headers.get('content-length') ?? 0);
  if (lengte > MAX_GROOTTE) throw new Error('Agenda te groot');
  const tekst = await r.text();
  if (tekst.length > MAX_GROOTTE) throw new Error('Agenda te groot');
  if (!tekst.includes('BEGIN:VCALENDAR')) throw new Error('Geen agenda ontvangen');
  return tekst;
}

/** Nieuwe UID's krijgen vandaag als "eerste keer gezien"; oude blijven staan. */
export function werkGezienBij(oud: Record<string, Dag>, agenda: Agenda, vandaag: Dag): Record<string, Dag> {
  const nieuw: Record<string, Dag> = {};
  const grens = plusDagen(vandaag, -120); // oude opdrachten vergeten
  for (const o of agenda.opdrachten) {
    if (o.datum < grens) continue;
    nieuw[o.uid] = oud[o.uid] ?? vandaag;
  }
  return nieuw;
}

/**
 * Geeft de agenda van een leerling: uit de cache als die minder dan 1 uur oud is,
 * anders opnieuw bij Smartschool. Lukt dat niet, dan de laatste versie ("oud").
 */
export async function agendaVan(
  l: Pick<Leerling, 'id' | 'icsUrl'>,
  opties: { nu?: Date; forceer?: boolean; alleenCache?: boolean } = {}
): Promise<AgendaResultaat> {
  const nu = opties.nu ?? new Date();
  const store = icsCacheStore();
  const cache = (await store.get(l.id, { type: 'json' })) as CacheItem | null;

  if (cache && (opties.alleenCache || (!opties.forceer && nu.getTime() - Date.parse(cache.opgehaald) < CACHE_MS))) {
    return { item: cache, bron: 'cache' };
  }

  try {
    const tekst = await haalIcs(l.icsUrl);
    const vandaag = dagInBrussel(nu);
    const agenda = parseIcs(tekst, {
      van: plusDagen(vandaag, -120),
      tot: plusDagen(vandaag, 240),
      typeAliassen: tijden.typeAliassen,
    });
    const item: CacheItem = { opgehaald: nu.toISOString(), agenda, gezien: werkGezienBij(cache?.gezien ?? {}, agenda, vandaag) };
    await store.setJSON(l.id, item);
    return { item, bron: 'live' };
  } catch (e) {
    // De link zelf nooit loggen (die is geheim).
    console.warn(`Agenda van ${l.id} niet gelezen: ${(e as Error).message}`);
    if (cache) return { item: cache, bron: 'oud' };
    throw new GeenAgenda('Smartschool is niet bereikbaar en er is nog geen kopie.');
  }
}

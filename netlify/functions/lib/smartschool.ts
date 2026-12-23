// Haalt de agenda van een leerling op bij Smartschool, met een cache van 1 uur.
// We bewaren NOOIT de ruwe ICS: alleen wat de parser eruit haalt (zonder namen van leerkrachten).
import { dagInBrussel, plusDagen, type Dag } from '../../../shared/datum';
import { werkArchiefBij } from './archief';
import { parseIcs, type Agenda } from './ics-parser';
import { controleerLink, noteerControle, testPrefix, type Koppeling } from './link.mjs';
import { icsCacheStore, koppelStore, type Leerling } from './stores';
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
/** De link werkt definitief niet meer (verwijderd, geen agenda, verkeerde doorverwijzing). */
export class LinkWerktNiet extends Error {}
/** Smartschool antwoordt even niet (time-out, netwerk, 5xx, 429). */
export class SmartschoolOnbereikbaar extends Error {}

const MAX_DOORVERWIJZINGEN = 2;

/**
 * Leest de ICS bij Smartschool (alleen op de server).
 * Doorverwijzingen volgen we zelf, en alleen naar een adres dat dezelfde controle doorstaat.
 */
export async function haalIcs(url: string, opties: { testPrefix?: string } = { testPrefix: testPrefix() }): Promise<string> {
  let huidig = url;
  for (let sprong = 0; ; sprong++) {
    let r: Response;
    try {
      r = await fetch(huidig, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: 'text/calendar, */*;q=0.5', 'User-Agent': 'Takenapp/1.0' },
        redirect: 'manual',
      });
    } catch (e) {
      throw new SmartschoolOnbereikbaar((e as Error).name === 'TimeoutError' ? 'time-out' : 'netwerkfout');
    }
    if (r.status >= 300 && r.status < 400) {
      const naar = r.headers.get('location');
      if (!naar || sprong >= MAX_DOORVERWIJZINGEN) throw new LinkWerktNiet('doorverwijzing');
      let volgende: string;
      try {
        volgende = new URL(naar, huidig).href;
      } catch {
        throw new LinkWerktNiet('doorverwijzing');
      }
      const c = controleerLink(volgende, opties);
      if (!c.ok) throw new LinkWerktNiet('doorverwijzing naar ander adres');
      huidig = c.url;
      continue;
    }
    if (r.status >= 500 || r.status === 408 || r.status === 429) throw new SmartschoolOnbereikbaar(`Smartschool antwoordde ${r.status}`);
    if (!r.ok) throw new LinkWerktNiet(`Smartschool antwoordde ${r.status}`);
    const lengte = Number(r.headers.get('content-length') ?? 0);
    if (lengte > MAX_GROOTTE) throw new LinkWerktNiet('agenda te groot');
    const tekst = await r.text();
    if (tekst.length > MAX_GROOTTE) throw new LinkWerktNiet('agenda te groot');
    if (!/^\s*BEGIN:VCALENDAR/i.test(tekst)) throw new LinkWerktNiet('geen agenda');
    return tekst;
  }
}

/** Zet ICS-tekst om naar een cache-item (zonder te bewaren). Gooit LinkWerktNiet als het geen leesbare agenda is. */
export function leesAgenda(tekst: string, nu: Date, vorige: CacheItem | null): CacheItem {
  const vandaag = dagInBrussel(nu);
  let agenda: Agenda;
  try {
    agenda = parseIcs(tekst, { van: plusDagen(vandaag, -120), tot: plusDagen(vandaag, 240), typeAliassen: tijden.typeAliassen });
  } catch {
    throw new LinkWerktNiet('agenda niet leesbaar');
  }
  return { opgehaald: nu.toISOString(), agenda, gezien: werkGezienBij(vorige?.gezien ?? {}, agenda, vandaag) };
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
 * Een link die definitief niet meer werkt, wordt zo genoteerd (de coach ziet "Link werkt niet meer").
 */
export async function agendaVan(
  l: Pick<Leerling, 'id'>,
  k: Koppeling | null,
  opties: { nu?: Date; forceer?: boolean; alleenCache?: boolean } = {}
): Promise<AgendaResultaat> {
  const nu = opties.nu ?? new Date();
  const cache = (await icsCacheStore().get(l.id, { type: 'json' })) as CacheItem | null;

  if (cache && (!k || opties.alleenCache || (!opties.forceer && nu.getTime() - Date.parse(cache.opgehaald) < CACHE_MS))) {
    return { item: cache, bron: k ? 'cache' : 'oud' };
  }
  if (!k) throw new GeenAgenda('Geen agenda-link.');

  try {
    const item = leesAgenda(await haalIcs(k.url), nu, cache);
    await icsCacheStore().setJSON(l.id, item);
    // Geschiedenis voor de coach; een fout hier mag de leerling nooit hinderen.
    await werkArchiefBij(l.id, item.agenda.opdrachten, nu, dagInBrussel(nu)).catch((e) => console.warn(`Archief van ${l.id}: ${(e as Error).message}`));
    if (k.controle && !k.controle.ok) await noteerControle(koppelStore(), l.id, k.url, true);
    return { item, bron: 'live' };
  } catch (e) {
    // De link zelf nooit loggen (die is geheim).
    console.warn(`Agenda van ${l.id} niet gelezen: ${(e as Error).message}`);
    if (e instanceof LinkWerktNiet) await noteerControle(koppelStore(), l.id, k.url, false, e.message);
    if (cache) return { item: cache, bron: 'oud' };
    throw new GeenAgenda('Smartschool is niet bereikbaar en er is nog geen kopie.');
  }
}

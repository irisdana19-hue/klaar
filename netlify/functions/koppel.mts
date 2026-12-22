// POST /api/koppel  { link }   (jeton van een leerling)
// Koppelt (of vervangt) de Smartschool-agenda van de leerling.
// De link wordt gecontroleerd, echt gelezen en pas dan bewaard. Hij gaat nooit terug naar de browser.
import type { Config } from '@netlify/functions';
import { dagInBrussel, maandagVan } from '../../shared/datum';
import { geenToegang, vereisLeerling } from './lib/auth';
import { json } from './lib/http';
import { bewaarKoppeling, controleerLink, eigenaarVan, leesFiche, testPrefix, type Koppeling } from './lib/link.mjs';
import { binnenLimiet } from './lib/ratelimit';
import { haalIcs, LinkWerktNiet, SmartschoolOnbereikbaar, leesAgenda, type CacheItem } from './lib/smartschool';
import { icsCacheStore, koppelStore } from './lib/stores';
import { takenVanWeek } from './lib/week';

const MAX_POGINGEN = 10;
const VENSTER_MS = 60 * 60 * 1000;

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const sessie = await vereisLeerling(req);
  if (!sessie) return geenToegang();
  const l = sessie.leerling;

  if (!(await binnenLimiet('koppel', l.id, MAX_POGINGEN, VENSTER_MS))) return json({ fout: 'te-veel' }, 429);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ fout: 'ongeldig' }, 400);
  }

  // 1. Vorm: https, *.smartschool.be, /planner/sync/ics/…
  const c = controleerLink(b?.link, { testPrefix: testPrefix() });
  if (!c.ok) return json({ fout: 'ongeldig' }, 400);
  const url = c.url;

  // 2. Hoort de link al bij een andere leerling? (zelfde boodschap: we verklappen niets)
  const store = koppelStore();
  const eigenaar = await eigenaarVan(store, url);
  if (eigenaar && eigenaar !== l.id) return json({ fout: 'ongeldig' }, 400);

  // 3. Is het echt een agenda? (doorverwijzingen alleen binnen dezelfde regels)
  const nu = new Date();
  let item: CacheItem;
  try {
    const tekst = await haalIcs(url);
    const fiche = await leesFiche(store, l.id);
    // Andere link dan voorheen: de oude agenda niet meer gebruiken.
    const vorige = fiche?.url === url ? ((await icsCacheStore().get(l.id, { type: 'json' })) as CacheItem | null) : null;
    item = leesAgenda(tekst, nu, vorige);
  } catch (e) {
    if (e instanceof SmartschoolOnbereikbaar) return json({ fout: 'smartschool-onbereikbaar' }, 503);
    if (e instanceof LinkWerktNiet) {
      console.warn(`Koppelen van ${l.id} mislukt: ${e.message}`); // nooit de link loggen
      return json({ fout: 'ongeldig' }, 400);
    }
    throw e;
  }

  // 4. Bewaren (vervangt een vorige link van deze leerling), en pas dan de agenda in de cache.
  if ((await bewaarKoppeling(store, l.id, url, 'leerling', nu.toISOString())) !== 'ok') {
    return json({ fout: 'ongeldig' }, 400);
  }
  await icsCacheStore().setJSON(l.id, item);

  // 5. Hoeveel taken ziet de leerling deze week? (zelfde telling als in Mijn week)
  const k = (await leesFiche(store, l.id)) as Koppeling;
  const week = await takenVanWeek(l, k, maandagVan(dagInBrussel(nu)), { nu, alleenCache: true });
  return json({ ok: true, aantal: week.taken.length, opgehaald: item.opgehaald });
};

export const config: Config = { path: '/api/koppel' };

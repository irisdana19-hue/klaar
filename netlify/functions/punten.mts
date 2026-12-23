// GET  /api/punten                                  (leerling) eigen punten + toetsen zonder punt
// POST /api/punten { uid, punt, max }               (leerling) punt invullen of wijzigen
//      /api/punten { uid, wis: true }               punt wissen
//      /api/punten { uid, geenPunt: true }          "er is geen punt" (niet meer vragen)
import type { Config } from '@netlify/functions';
import { dagInBrussel } from '../../shared/datum';
import { geenToegang, vereisLeerling } from './lib/auth';
import { json, nuVanServer } from './lib/http';
import { toetsenVan } from './lib/punt-toegang';
import { bewaarPunten, geldigPunt, leesPunten, openToetsen, perVak, PERIODES } from './lib/punten';
import { binnenLimiet } from './lib/ratelimit';

export default async (req: Request) => {
  const sessie = await vereisLeerling(req);
  if (!sessie) return geenToegang();
  const l = sessie.leerling;
  const nu = nuVanServer();
  const vandaag = dagInBrussel(nu);

  if (req.method === 'GET') {
    const [doc, toetsen] = await Promise.all([leesPunten(l.id), toetsenVan(l, nu)]);
    return json({
      vandaag,
      open: openToetsen(toetsen, doc, vandaag, 60),
      punten: Object.entries(doc.toetsen)
        .map(([uid, p]) => ({ uid, ...p }))
        .sort((a, b) => b.datum.localeCompare(a.datum)),
      perVak: perVak(doc),
      rapport: Object.values(doc.rapport).sort((a, b) => a.vak.localeCompare(b.vak, 'nl') || PERIODES.indexOf(a.periode) - PERIODES.indexOf(b.periode)),
    });
  }
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  if (!(await binnenLimiet('punten', l.id, 120, 60 * 60 * 1000))) return json({ fout: 'te-veel' }, 429);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ fout: 'ongeldig' }, 400);
  }
  if (typeof b?.uid !== 'string') return json({ fout: 'ongeldig' }, 400);
  // Alleen voor een echte, voorbije toets of taak uit de eigen agenda.
  const toets = (await toetsenVan(l, nu)).find((t) => t.uid === b.uid);
  const doc = await leesPunten(l.id);
  if (!toets && !doc.toetsen[b.uid as string]) return json({ fout: 'onbekend' }, 404);
  const uid = b.uid as string;

  if (b.wis === true) {
    delete doc.toetsen[uid];
  } else if (b.geenPunt === true) {
    doc.geenPunt[uid] = true;
  } else {
    const p = geldigPunt(b.punt, b.max);
    if (!p) return json({ fout: 'ongeldig-punt' }, 400);
    const info = toets ?? doc.toetsen[uid];
    doc.toetsen[uid] = { ...p, door: 'leerling', wie: null, op: nu.toISOString(), vak: info.vak, titel: info.titel, datum: info.datum, type: info.type };
    delete doc.geenPunt[uid];
  }
  await bewaarPunten(l.id, doc);
  return json({ ok: true });
};

export const config: Config = { path: '/api/punten' };

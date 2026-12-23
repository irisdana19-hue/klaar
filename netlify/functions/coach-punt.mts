// POST /api/coach/punt   (ALLEEN met een coach-jeton; alleen leerlingen van de eigen klas)
//   { leerlingId, soort: "toets", uid, punt, max }           punt van een toets invullen of wijzigen
//   { leerlingId, soort: "toets", uid, wis: true }           wissen
//   { leerlingId, soort: "rapport", periode, vak, procent }  rapportpunt
//   { leerlingId, soort: "rapport", periode, vak, wis: true }
import type { Config } from '@netlify/functions';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import { geldigeFocus } from './lib/fiche';
import { json, nuVanServer } from './lib/http';
import { toetsenVan } from './lib/punt-toegang';
import { bewaarPunten, geldigProcent, geldigPunt, leesPunten, PERIODES, type RapportPeriode } from './lib/punten';
import { leerling } from './lib/stores';

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const sessie = await vereisCoach(req);
  if (!sessie) return jetonUitVerzoek(req)?.rol === 'leerling' ? verboden() : geenToegang();

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ fout: 'ongeldig' }, 400);
  }
  const l = typeof b?.leerlingId === 'string' ? await leerling(b.leerlingId) : null;
  if (!l || !zietLeerling(sessie.coach, l)) return json({ fout: 'onbekend' }, 404);
  const nu = nuVanServer();
  const doc = await leesPunten(l.id);

  if (b.soort === 'toets' && typeof b.uid === 'string') {
    const uid = b.uid;
    const toets = (await toetsenVan(l, nu)).find((t) => t.uid === uid);
    if (!toets && !doc.toetsen[uid]) return json({ fout: 'onbekend' }, 404);
    if (b.wis === true) delete doc.toetsen[uid];
    else {
      const p = geldigPunt(b.punt, b.max);
      if (!p) return json({ fout: 'ongeldig-punt' }, 400);
      const info = toets ?? doc.toetsen[uid];
      doc.toetsen[uid] = { ...p, door: 'coach', wie: sessie.coach.voornaam, op: nu.toISOString(), vak: info.vak, titel: info.titel, datum: info.datum, type: info.type };
      delete doc.geenPunt[uid];
    }
  } else if (b.soort === 'rapport' && PERIODES.includes(b.periode as RapportPeriode)) {
    const vak = geldigeFocus([b.vak])?.[0];
    if (!vak) return json({ fout: 'ongeldig' }, 400);
    const sleutel = `${b.periode}|${vak}`;
    if (b.wis === true) delete doc.rapport[sleutel];
    else {
      const procent = geldigProcent(b.procent);
      if (procent === null) return json({ fout: 'ongeldig-punt' }, 400);
      doc.rapport[sleutel] = { vak, periode: b.periode as RapportPeriode, procent, wie: sessie.coach.voornaam, op: nu.toISOString() };
    }
  } else {
    return json({ fout: 'ongeldig' }, 400);
  }
  await bewaarPunten(l.id, doc);
  return json({ ok: true });
};

export const config: Config = { path: '/api/coach/punt' };

// POST /api/coach/notitie   (ALLEEN met een coach-jeton; alleen leerlingen van de eigen klas)
//   { leerlingId, tekst }       notitie toevoegen (alle begeleiders kunnen ze lezen, de leerling nooit)
//   { leerlingId, wis: "<id>" } eigen notitie wissen
import { randomUUID } from 'node:crypto';
import type { Config } from '@netlify/functions';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import { json } from './lib/http';
import { bewaarNotities, leesNotities, MAX_NOTITIE } from './lib/punten';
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
  const lijst = await leesNotities(l.id);
  const ik = sessie.jeton.sub;

  if (typeof b.wis === 'string') {
    const n = lijst.find((x) => x.id === b.wis);
    if (!n) return json({ fout: 'onbekend' }, 404);
    if (n.door !== ik) return json({ fout: 'niet-van-jou' }, 403);
    await bewaarNotities(l.id, lijst.filter((x) => x !== n));
    return json({ ok: true });
  }
  const tekst = typeof b.tekst === 'string' ? b.tekst.replace(/\r\n/g, '\n').trim() : '';
  if (!tekst || tekst.length > MAX_NOTITIE) return json({ fout: 'ongeldig' }, 400);
  lijst.push({ id: randomUUID(), tekst, wie: sessie.coach.voornaam, door: ik, op: new Date().toISOString() });
  await bewaarNotities(l.id, lijst);
  return json({ ok: true });
};

export const config: Config = { path: '/api/coach/notitie' };

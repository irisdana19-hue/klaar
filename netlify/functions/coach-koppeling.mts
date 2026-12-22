// POST /api/coach/koppeling  { leerlingId, actie: "wissen" }   (ALLEEN met een coach-jeton)
// Wist de agenda-link van een leerling. Statussen en geschiedenis blijven; de leerling koppelt opnieuw.
// De link zelf wordt nooit getoond, ook niet aan de coach.
import type { Config } from '@netlify/functions';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import { json } from './lib/http';
import { wisKoppeling } from './lib/link.mjs';
import { icsCacheStore, koppelStore, leerling } from './lib/stores';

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
  if (b?.actie !== 'wissen' || typeof b.leerlingId !== 'string') return json({ fout: 'ongeldig' }, 400);
  const l = await leerling(b.leerlingId);
  // Een leerling van een andere groep: zelfde antwoord als een onbestaande leerling.
  if (!l || !zietLeerling(sessie.coach, l)) return json({ fout: 'onbekend' }, 404);

  await wisKoppeling(koppelStore(), l.id);
  await icsCacheStore().delete(l.id);
  console.info(`Koppeling van ${l.id} gewist door een coach.`);
  return json({ ok: true, koppeling: 'ontbreekt' });
};

export const config: Config = { path: '/api/coach/koppeling' };

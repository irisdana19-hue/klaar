// POST /api/coach/focus  { leerlingId, vakken: string[] }   (ALLEEN met een coach-jeton)
// De begeleider kiest samen met de leerling maximum 3 vakken. Een lege lijst = terug naar het voorstel.
import type { Config } from '@netlify/functions';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import { geldigeFocus } from './lib/fiche';
import { json } from './lib/http';
import { begeleidingStore, leerling } from './lib/stores';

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
  const vakken = geldigeFocus(b?.vakken);
  if (typeof b?.leerlingId !== 'string' || !vakken) return json({ fout: 'ongeldig' }, 400);
  const l = await leerling(b.leerlingId);
  if (!l || !zietLeerling(sessie.coach, l)) return json({ fout: 'onbekend' }, 404);

  const sleutel = `focus/${l.id}`;
  if (!vakken.length) await begeleidingStore().delete(sleutel);
  else await begeleidingStore().setJSON(sleutel, { vakken, door: sessie.coach.voornaam, op: new Date().toISOString() });
  return json({ ok: true, vakken });
};

export const config: Config = { path: '/api/coach/focus' };

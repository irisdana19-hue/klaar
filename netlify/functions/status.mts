// POST /api/status  { taakId, dag, status, hulp, ts }  (jeton van een leerling)
// Bewaart de status in de store "status" (sleutel <leerlingId>/<ISO-week>) + een logboek.
import type { Config } from '@netlify/functions';
import { isDag, maandagVan } from '../../shared/datum';
import type { Status } from '../../shared/types';
import { geenToegang, vereisLeerling } from './lib/auth';
import { json } from './lib/http';
import { statusStore } from './lib/stores';
import { leesStatus, pasStatusToe, statusSleutel } from './lib/week';

const STATUSSEN: Status[] = ['todo', 'bezig', 'klaar'];

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const sessie = await vereisLeerling(req);
  if (!sessie) return geenToegang();

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ fout: 'ongeldig' }, 400);
  }
  const taakId = typeof b.taakId === 'string' && b.taakId.length <= 300 ? b.taakId : null;
  const dag = isDag(b.dag) ? b.dag : null;
  const status = STATUSSEN.includes(b.status as Status) ? (b.status as Status) : null;
  const hulp = typeof b.hulp === 'boolean' ? b.hulp : null;
  const ts = typeof b.ts === 'string' && !Number.isNaN(Date.parse(b.ts)) ? new Date(b.ts).toISOString() : null;
  if (!taakId || !dag || !status || hulp === null || !ts) return json({ fout: 'ongeldig' }, 400);

  // Een klok die in de toekomst loopt mag latere wijzigingen niet blokkeren.
  const nu = new Date();
  const tsVeilig = Date.parse(ts) > nu.getTime() + 5 * 60_000 ? nu.toISOString() : ts;

  const id = sessie.leerling.id;
  const doc = await leesStatus(id, maandagVan(dag));
  const toegepast = pasStatusToe(doc, { taakId, status, hulp, ts: tsVeilig }, nu.toISOString());
  if (toegepast) await statusStore().setJSON(statusSleutel(id, dag), doc);
  return json({ ok: true, toegepast, huidig: doc.taken[taakId] });
};

export const config: Config = { path: '/api/status' };

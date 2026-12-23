// Archief van alle opdrachten van een leerling, zodat de geschiedenis blijft bestaan
// ook als Smartschool oude opdrachten niet meer meestuurt.
import { plusDagen, type Dag } from '../../../shared/datum';
import type { Opdracht } from './ics-parser';
import { archiefStore } from './stores';

export interface Archief {
  opdrachten: Record<string, Opdracht>;
  bijgewerkt: string;
}

/** Hoe lang we opdrachten bewaren (iets meer dan een schooljaar). */
const BEWAAR_DAGEN = 400;

/** Voegt nieuwe/gewijzigde opdrachten toe; vergeet heel oude. Zuiver (getest). */
export function voegToe(oud: Archief | null, opdrachten: Opdracht[], nu: Date, vandaag: Dag): { archief: Archief; veranderd: boolean } {
  const grens = plusDagen(vandaag, -BEWAAR_DAGEN);
  const lijst: Record<string, Opdracht> = {};
  let veranderd = !oud;
  for (const [uid, o] of Object.entries(oud?.opdrachten ?? {})) {
    if (o.datum >= grens) lijst[uid] = o;
    else veranderd = true;
  }
  for (const o of opdrachten) {
    if (o.datum < grens) continue;
    if (JSON.stringify(lijst[o.uid]) !== JSON.stringify(o)) {
      lijst[o.uid] = o;
      veranderd = true;
    }
  }
  return { archief: { opdrachten: lijst, bijgewerkt: veranderd ? nu.toISOString() : (oud?.bijgewerkt ?? nu.toISOString()) }, veranderd };
}

export async function leesArchief(leerlingId: string): Promise<Archief | null> {
  return (await archiefStore().get(leerlingId, { type: 'json' })) as Archief | null;
}

/** Na elke verse lezing bij Smartschool: archief bijwerken (alleen schrijven als er iets veranderde). */
export async function werkArchiefBij(leerlingId: string, opdrachten: Opdracht[], nu: Date, vandaag: Dag): Promise<void> {
  const { archief, veranderd } = voegToe(await leesArchief(leerlingId), opdrachten, nu, vandaag);
  if (veranderd) await archiefStore().setJSON(leerlingId, archief);
}

/** Alle gekende opdrachten: archief + huidige agenda (de huidige versie wint). */
export function samenvoegen(archief: Archief | null, huidig: Opdracht[]): Opdracht[] {
  const m = new Map<string, Opdracht>(Object.entries(archief?.opdrachten ?? {}));
  for (const o of huidig) m.set(o.uid, o);
  return [...m.values()].sort((a, b) => a.datum.localeCompare(b.datum) || a.uid.localeCompare(b.uid));
}

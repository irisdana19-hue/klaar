// Agenda-link van een leerling lezen (met overzetting van oude lijsten).
import { bewaarKoppeling, leesFiche, type Koppeling } from './link.mjs';
import { koppelStore, type Leerling } from './stores';

/**
 * De werkende fiche van een leerling, of null als er geen link is.
 * Oude leerlingenlijsten hadden de link in "config": die wordt één keer overgezet (bron "upload").
 * Na "wissen" door de coach blijft er een fiche { gewist } staan, zodat de oude link niet terugkomt.
 */
export async function koppelingVan(l: Pick<Leerling, 'id' | 'icsUrl'>): Promise<Koppeling | null> {
  const store = koppelStore();
  const fiche = await leesFiche(store, l.id);
  if (fiche?.url) return fiche;
  if (fiche || !l.icsUrl) return null;
  if ((await bewaarKoppeling(store, l.id, l.icsUrl, 'upload')) !== 'ok') return null;
  return (await leesFiche(store, l.id)) as Koppeling;
}

// Gemeenschappelijk voor de leerling- en coach-routes van punten.
import { dagInBrussel } from '../../../shared/datum';
import { schooljaarStart } from './fiche';
import { bekendeOpdrachten, voorbijeToetsen, type PuntToets } from './punten';
import { koppelingVan } from './koppeling';
import { agendaVan } from './smartschool';
import type { Leerling } from './stores';

/** Voorbije opdrachten van dit schooljaar die een punt kunnen krijgen (uit de bewaarde agenda + archief). */
export async function toetsenVan(l: Leerling, nu: Date): Promise<PuntToets[]> {
  const vandaag = dagInBrussel(nu);
  const k = await koppelingVan(l).catch(() => null);
  const agenda = await agendaVan(l, k, { nu, alleenCache: true }).catch(() => null);
  const opdrachten = await bekendeOpdrachten(l.id, agenda?.item.agenda ?? null);
  return voorbijeToetsen(opdrachten, agenda?.item.agenda.evaluaties ?? [], vandaag, schooljaarStart(vandaag));
}

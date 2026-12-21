// Teksten in eenvoudig Nederlands, zoals in de maquette.
import { DAGNAMEN, MAANDEN, MAANDEN_KORT, dagInBrussel, dagLabel, dagNummer, duur, maandIndex, uurInBrussel, verschilDagen, weekdag, type Dag } from '../shared/datum';
import type { Soort, Status, Taak } from '../shared/types';

export const TYPE_LABEL: Record<Soort, string> = {
  meebrengen: 'Meebrengen',
  kleineToets: 'Kleine toets',
  groteToets: 'Grote toets',
  taak: 'Taak',
  lectuur: 'Lectuur',
  presentatie: 'Presentatie',
  examen: 'Examen',
  studeren: 'Studeren voor toets',
};

/** Icoon per soort (lectuur = boek, presentatie/examen = ster zoals een grote toets). */
export const TYPE_ICOON: Record<Soort, string> = {
  meebrengen: 'meebrengen',
  kleineToets: 'kleineToets',
  groteToets: 'groteToets',
  taak: 'taak',
  lectuur: 'studeren',
  presentatie: 'groteToets',
  examen: 'groteToets',
  studeren: 'studeren',
};

export const STATUS_LABEL: Record<Status, string> = { todo: 'Te doen', bezig: 'Bezig', klaar: 'Klaar' };
export const STATUS_ICOON: Record<Status, string> = { todo: 'cirkel', bezig: 'klok', klaar: 'vink' };
export const VOLGENDE_STATUS: Record<Status, Status> = { todo: 'bezig', bezig: 'klaar', klaar: 'todo' };

export const isToets = (t: Taak) => t.soort !== 'studeren' && t.minuten === 0 && ['kleineToets', 'groteToets', 'examen', 'presentatie'].includes(t.soort);

/** "11 jan" */
export const kortDatum = (d: Dag) => `${dagNummer(d)} ${MAANDEN_KORT[maandIndex(d)]}`;
/** "Woensdag 13 jan" */
export const DagLabel = (d: Dag) => {
  const s = dagLabel(d);
  return s[0].toUpperCase() + s.slice(1);
};
/** "maandag 4 januari" */
export const langeDatum = (d: Dag) => `${DAGNAMEN[weekdag(d)].toLowerCase()} ${dagNummer(d)} ${MAANDEN[maandIndex(d)]}`;

/** "Kleine toets Chemie" */
export const toetsNaam = (t: Taak) => (t.voor ? `${TYPE_LABEL[t.voor.soort]} ${t.vak}` : `${TYPE_LABEL[t.soort]} ${t.vak}`);

/** Regel met de deadline op een kaart. */
export function deadlineTekst(t: Taak, kort = false): string {
  const d = kort ? dagLabel(t.deadline).replace(/^(\w\w)\w+/, '$1') : dagLabel(t.deadline);
  if (t.soort === 'studeren') return `Toets: ${d}`;
  if (isToets(t)) return DagLabel(t.deadline);
  if (t.soort === 'meebrengen') return `Meebrengen: ${d}`;
  return `Tegen ${d}`;
}

/** Tijd op een kaart: "± 35 min", "In je boekentas", "Op school". */
export function tijdTekst(t: Taak): string {
  if (t.soort === 'meebrengen') return 'In je boekentas';
  if (isToets(t) || !t.minuten) return 'Op school';
  return `± ${duur(t.minuten)}`;
}

/** "woensdag 16:30", "vandaag 16:30" of "woensdag 6 jan, 16:30". */
export function bijlesTekst(b: { datum: Dag; tijd: string | null }, vandaag: Dag): string {
  const verschil = verschilDagen(vandaag, b.datum);
  const uur = b.tijd ? (verschil > 6 ? `, ${b.tijd}` : ` ${b.tijd}`) : '';
  if (verschil === 0) return `vandaag${uur}`;
  if (verschil === 1) return `morgen${uur}`;
  if (verschil > 0 && verschil <= 6) return `${DAGNAMEN[weekdag(b.datum)].toLowerCase()}${uur}`;
  return `${dagLabel(b.datum)}${uur}`;
}

/** "vandaag 10:15" of "12 jan 10:15" */
export function tijdstipTekst(iso: string | null, vandaag: Dag): string {
  if (!iso) return 'eerder';
  const d = new Date(iso);
  const dag = dagInBrussel(d);
  return `${dag === vandaag ? 'vandaag' : kortDatum(dag)} ${uurInBrussel(d)}`;
}

export { duur };

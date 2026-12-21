// Datums als tekst "YYYY-MM-DD" (kalenderdag in Brussel). Zo vermijden we tijdzonefouten.

export const TIJDZONE = 'Europe/Brussels';

export type Dag = string; // "2027-01-13"

const dagFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIJDZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const uurFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIJDZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Kalenderdag in Brussel van een moment. */
export function dagInBrussel(d: Date): Dag {
  return dagFmt.format(d);
}

/** Uur in Brussel ("16:30"). */
export function uurInBrussel(d: Date): string {
  return uurFmt.format(d);
}

export function isDag(s: unknown): s is Dag {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
}

function naarUtc(d: Dag): Date {
  return new Date(d + 'T00:00:00Z');
}

export function plusDagen(d: Dag, n: number): Dag {
  const x = naarUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

/** Aantal dagen van a naar b (b - a). */
export function verschilDagen(a: Dag, b: Dag): number {
  return Math.round((naarUtc(b).getTime() - naarUtc(a).getTime()) / 86_400_000);
}

/** 0 = maandag ... 6 = zondag */
export function weekdag(d: Dag): number {
  return (naarUtc(d).getUTCDay() + 6) % 7;
}

/** Maandag van de week waarin d valt. */
export function maandagVan(d: Dag): Dag {
  return plusDagen(d, -weekdag(d));
}

/** ISO-weeksleutel, bv. "2027-W02". */
export function isoWeek(d: Dag): string {
  const donderdag = plusDagen(d, 3 - weekdag(d));
  const jaar = donderdag.slice(0, 4);
  const week = Math.floor(verschilDagen(`${jaar}-01-01`, donderdag) / 7) + 1;
  return `${jaar}-W${String(week).padStart(2, '0')}`;
}

export function weekDagen(maandag: Dag): Dag[] {
  return Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i));
}

export const DAGNAMEN = ['Maandag', 'Dinsdag', 'Woensdag', 'Donderdag', 'Vrijdag', 'Zaterdag', 'Zondag'];
export const DAGNAMEN_KORT = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
export const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
export const MAANDEN_KORT = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

export function dagNummer(d: Dag): number {
  return Number(d.slice(8, 10));
}
export function maandIndex(d: Dag): number {
  return Number(d.slice(5, 7)) - 1;
}

/** "woensdag 13 jan" */
export function dagLabel(d: Dag): string {
  return `${DAGNAMEN[weekdag(d)].toLowerCase()} ${dagNummer(d)} ${MAANDEN_KORT[maandIndex(d)]}`;
}

/** "Week van 11 t.e.m. 17 januari" (of "28 december t.e.m. 3 januari") */
export function weekLabel(maandag: Dag): string {
  const zondag = plusDagen(maandag, 6);
  const m1 = maandIndex(maandag);
  const m2 = maandIndex(zondag);
  const begin = m1 === m2 ? `${dagNummer(maandag)}` : `${dagNummer(maandag)} ${MAANDEN[m1]}`;
  return `Week van ${begin} t.e.m. ${dagNummer(zondag)} ${MAANDEN[m2]}`;
}

/** Minuten als "45 min", "1 u", "4 u 30". */
export function duur(min: number): string {
  if (min < 60) return `${min} min`;
  const u = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${u} u ${String(r).padStart(2, '0')}` : `${u} u`;
}

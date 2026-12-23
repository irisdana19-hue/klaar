// Leerlingfiche voor de coach: wat kreeg de leerling, volgt ze haar schema, samenvatting semester 1.
// Alles hier is zuiver (getest); fiche.mts haalt de gegevens op.
import { dagInBrussel, maandagVan, plusDagen, type Dag } from '../../../shared/datum';
import type { Status, Taak, TaakStatus, TypeSleutel } from '../../../shared/types';
import type { Opdracht } from './ics-parser';
import { isToetsItem, ouderId } from './week';

export const MAX_FOCUS = 3;
/** Aantal weken in "Volgt ze haar schema?". */
export const OPVOLG_WEKEN = 6;
/** Hoe ver vooruit "Binnenkort" kijkt. */
export const BINNENKORT_DAGEN = 21;

// ---------- Periodes ----------

/** Eerste dag van het schooljaar (1 september). */
export function schooljaarStart(vandaag: Dag): Dag {
  const jaar = Number(vandaag.slice(0, 4));
  const maand = Number(vandaag.slice(5, 7));
  return `${maand >= 9 ? jaar : jaar - 1}-09-01`;
}

/** Semester 1: 1 september t.e.m. 31 december. */
export function semester1(vandaag: Dag): { van: Dag; tot: Dag } {
  const van = schooljaarStart(vandaag);
  return { van, tot: `${van.slice(0, 4)}-12-31` };
}

/** De echte opvolging (vinkjes) telt vanaf semester 2. */
export function opvolgingStart(vandaag: Dag): Dag {
  return plusDagen(semester1(vandaag).tot, 1);
}

// ---------- Kleur ----------

export type Kleur = 'groen' | 'oranje' | 'rood' | 'grijs';

/** Groen ≥ 80 %, oranje ≥ 50 %, anders rood; grijs als er (nog) niets te meten is. */
export function kleurVan(goed: number, totaal: number): Kleur {
  if (!totaal) return 'grijs';
  const p = goed / totaal;
  return p >= 0.8 ? 'groen' : p >= 0.5 ? 'oranje' : 'rood';
}

// ---------- Opvolging ----------

export interface Cijfers {
  /** Kaarten waarvan de geplande dag voorbij is (de toets zelf telt niet: die gebeurt op school). */
  gepland: number;
  /** Klaar op de geplande dag of vroeger. */
  volgensPlanning: number;
  /** Kaarten waarvan de deadline voorbij is. */
  deadlineVoorbij: number;
  /** Klaar vóór of op de deadline. */
  opTijd: number;
  /** Deadline voorbij en nog op "Te doen". */
  nietBegonnen: number;
  /** Kaarten met een hulpvraag (ook in de toekomst). */
  hulp: number;
}

const leeg = (): Cijfers => ({ gepland: 0, volgensPlanning: 0, deadlineVoorbij: 0, opTijd: 0, nietBegonnen: 0, hulp: 0 });

/** Dag (Brussel) waarop de kaart op "Klaar" gezet werd, of null. */
export function klaarDag(st: TaakStatus | undefined): Dag | null {
  if (st?.status !== 'klaar') return null;
  const d = new Date(st.ts);
  return Number.isNaN(d.getTime()) ? null : dagInBrussel(d);
}

export function cijfersVan(kaarten: Taak[], status: Record<string, TaakStatus>, vandaag: Dag): Cijfers {
  const c = leeg();
  for (const t of kaarten) {
    const st = status[t.id];
    if (st?.hulp) c.hulp++;
    if (isToetsItem(t)) continue;
    const klaarOp = klaarDag(st);
    if (t.dag < vandaag) {
      c.gepland++;
      if (klaarOp && klaarOp <= t.dag) c.volgensPlanning++;
    }
    if (t.deadline < vandaag) {
      c.deadlineVoorbij++;
      if (klaarOp && klaarOp <= t.deadline) c.opTijd++;
      if ((st?.status ?? 'todo') === 'todo') c.nietBegonnen++;
    }
  }
  return c;
}

export interface WeekCijfers extends Cijfers {
  maandag: Dag;
  kleur: Kleur;
}

/** Per vak: cijfers voor elk van de laatste weken (oudste eerst) en het totaal. */
export function opvolgingPerVak(
  kaarten: Taak[],
  status: Record<string, TaakStatus>,
  vandaag: Dag,
  vakken: string[],
  weken = OPVOLG_WEKEN
): Record<string, { weken: WeekCijfers[]; totaal: Cijfers & { kleur: Kleur } }> {
  const start = opvolgingStart(vandaag);
  const huidige = maandagVan(vandaag);
  const maandagen = Array.from({ length: weken }, (_, i) => plusDagen(huidige, (i - weken + 1) * 7));
  const uit: Record<string, { weken: WeekCijfers[]; totaal: Cijfers & { kleur: Kleur } }> = {};
  for (const vak of vakken) {
    const vanVak = kaarten.filter((t) => t.vak === vak && t.dag >= start);
    const perWeek = maandagen.map((m) => {
      const c = cijfersVan(vanVak.filter((t) => t.dag >= m && t.dag <= plusDagen(m, 6)), status, vandaag);
      return { maandag: m, ...c, kleur: m < maandagVan(start) ? ('grijs' as Kleur) : kleurVan(c.volgensPlanning, c.gepland) };
    });
    const totaal = cijfersVan(vanVak.filter((t) => t.dag >= maandagen[0] && t.dag <= plusDagen(huidige, 6)), status, vandaag);
    uit[vak] = { weken: perWeek, totaal: { ...totaal, kleur: kleurVan(totaal.volgensPlanning, totaal.gepland) } };
  }
  return uit;
}

// ---------- Opdrachten per vak ----------

export interface FicheItem {
  uid: string;
  type: TypeSleutel;
  titel: string;
  beschrijving: string;
  datum: Dag;
  /** null = niet opgevolgd (vóór de start van de opvolging, of geen kaarten bekend). */
  status: Status | null;
  klaarOp: Dag | null;
  hulp: boolean;
  /** Bij een toets: hoeveel studeermomenten klaar zijn. */
  momenten: { klaar: number; totaal: number } | null;
  /** Deadline voorbij en niet klaar. */
  teLaat: boolean;
}

/** Eén regel per opdracht, met de staat van al haar kaarten (opdracht, delen, studeermomenten). */
export function itemVan(o: Opdracht, kaarten: Taak[], status: Record<string, TaakStatus>, vandaag: Dag, type: TypeSleutel): FicheItem {
  const eigen = kaarten.filter((t) => ouderId(t) === o.uid);
  const opgevolgd = o.datum >= opvolgingStart(vandaag) && eigen.length > 0;
  const werk = eigen.filter((t) => !isToetsItem(t));
  const st = (t: Taak) => status[t.id];
  const hulp = eigen.some((t) => st(t)?.hulp);
  let s: Status | null = null;
  let klaarOp: Dag | null = null;
  if (opgevolgd) {
    const telt = werk.length ? werk : eigen;
    const alleKlaar = telt.every((t) => st(t)?.status === 'klaar');
    const iets = telt.some((t) => st(t) && st(t)!.status !== 'todo');
    s = alleKlaar ? 'klaar' : iets ? 'bezig' : 'todo';
    if (alleKlaar) klaarOp = telt.map((t) => klaarDag(st(t))).filter(Boolean).sort().pop() ?? null;
  }
  const studeer = eigen.filter((t) => t.soort === 'studeren');
  return {
    uid: o.uid,
    type,
    titel: o.titel,
    beschrijving: o.beschrijving,
    datum: o.datum,
    status: s,
    klaarOp,
    hulp,
    momenten: studeer.length ? { klaar: studeer.filter((t) => st(t)?.status === 'klaar').length, totaal: studeer.length } : null,
    // Bij een toets: te laat als de studeermomenten niet klaar zijn toen de toets kwam.
    teLaat: opgevolgd && o.datum < vandaag && s !== 'klaar' && werk.length > 0,
  };
}

// ---------- Focusvakken ----------

const TOETSEN: TypeSleutel[] = ['kleineToets', 'groteToets', 'examen', 'presentatie'];

/** Voorstel als de begeleider nog niets koos: vakken met de meeste toetsen, taken en hulpvragen (laatste 120 dagen). */
export function stelFocusVoor(opdrachten: Opdracht[], kaarten: Taak[], status: Record<string, TaakStatus>, vandaag: Dag): string[] {
  const grens = plusDagen(vandaag, -120);
  const score = new Map<string, number>();
  const plus = (vak: string, n: number) => vak && score.set(vak, (score.get(vak) ?? 0) + n);
  for (const o of opdrachten) {
    if (o.datum < grens || o.type === 'meebrengen') continue;
    plus(o.vak, TOETSEN.includes(o.type) ? 2 : 1);
  }
  for (const t of kaarten) if (status[t.id]?.hulp) plus(t.vak, 3);
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nl'))
    .slice(0, MAX_FOCUS)
    .map(([v]) => v);
}

/** Controleert een keuze van de begeleider. */
export function geldigeFocus(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > MAX_FOCUS) return null;
  const uit: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string') return null;
    const s = x.trim().replace(/\s+/g, ' ');
    if (!s || s.length > 60) return null;
    if (!uit.includes(s)) uit.push(s);
  }
  return uit;
}

// ---------- Semester 1 ----------

export interface SemesterVak {
  vak: string;
  taken: number;
  kleineToetsen: number;
  groteToetsen: number;
  examens: number;
  anders: number;
  /** Toetsen, examens en taken, met datum (oudste eerst). */
  onderwerpen: { datum: Dag; type: TypeSleutel; titel: string }[];
}

export function semesterSamenvatting(opdrachten: Opdracht[], vandaag: Dag, typeVan: (o: Opdracht) => TypeSleutel) {
  const { van, tot } = semester1(vandaag);
  const binnen = opdrachten.filter((o) => o.datum >= van && o.datum <= tot);
  const perVak = new Map<string, SemesterVak>();
  for (const o of binnen) {
    const v = perVak.get(o.vak) ?? { vak: o.vak, taken: 0, kleineToetsen: 0, groteToetsen: 0, examens: 0, anders: 0, onderwerpen: [] };
    const type = typeVan(o);
    if (type === 'taak' || type === 'lectuur') v.taken++;
    else if (type === 'kleineToets') v.kleineToetsen++;
    else if (type === 'groteToets' || type === 'presentatie') v.groteToetsen++;
    else if (type === 'examen') v.examens++;
    else v.anders++;
    if (type !== 'meebrengen') v.onderwerpen.push({ datum: o.datum, type, titel: o.titel });
    perVak.set(o.vak, v);
  }
  const vakken = [...perVak.values()].sort((a, b) => b.onderwerpen.length - a.onderwerpen.length || a.vak.localeCompare(b.vak, 'nl'));
  return { van, tot, vanaf: binnen[0]?.datum ?? null, vakken };
}

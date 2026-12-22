// Alles rond "één week": taken van de week, bevroren kopieën, statussen en het coachoverzicht.
import { dagInBrussel, isoWeek, plusDagen, weekDagen, type Dag } from '../../../shared/datum';
import type { Periode, Status, Taak, TaakStatus } from '../../../shared/types';
import type { Agenda, Bijles } from './ics-parser';
import { volgendeBijles } from './ics-parser';
import { plan } from './planner';
import type { Koppeling } from './link.mjs';
import { agendaVan, type Bron } from './smartschool';
import { snapshotStore, statusStore, type Leerling } from './stores';
import { tijden } from './tijden';

// ---------- Zuivere functies (getest) ----------

/** Id van de "ouder": de toets of opdracht waar een moment bij hoort. */
export const ouderId = (t: Taak) => t.voor?.id ?? t.id.split('#')[0];

/** Soorten die een toets zijn (die staan op de dag zelf, "Op school"). */
export const isToetsItem = (t: Taak) =>
  t.soort !== 'studeren' && t.minuten === 0 && ['kleineToets', 'groteToets', 'examen', 'presentatie'].includes(t.soort);

/**
 * Taken van de week, plus de verwante taken buiten de week
 * (bv. de andere studeermomenten van een toets, voor "Jouw plan").
 */
export function splitsWeek(alle: Taak[], maandag: Dag): { taken: Taak[]; buiten: Taak[] } {
  const zondag = plusDagen(maandag, 6);
  const taken = alle.filter((t) => t.dag >= maandag && t.dag <= zondag);
  const ouders = new Set(taken.map(ouderId));
  const buiten = alle.filter((t) => (t.dag < maandag || t.dag > zondag) && ouders.has(ouderId(t)));
  return { taken, buiten };
}

export interface DagInfo {
  datum: Dag;
  minuten: number;
  toetsdag: boolean;
  aantal: number;
}

export function dagOverzicht(taken: Taak[], maandag: Dag): DagInfo[] {
  return weekDagen(maandag).map((datum) => {
    const v = taken.filter((t) => t.dag === datum);
    return { datum, minuten: v.reduce((s, t) => s + t.minuten, 0), toetsdag: v.some(isToetsItem), aantal: v.length };
  });
}

/** Vakantie die in deze week valt (en of ze de hele week dekt). */
export function vakantieInWeek(vakanties: Periode[], maandag: Dag) {
  const zondag = plusDagen(maandag, 6);
  const v = vakanties.find((p) => p.van <= zondag && p.tot >= maandag);
  if (!v) return null;
  // "hele week": van maandag t.e.m. vrijdag vrij
  return { ...v, heleWeek: v.van <= maandag && v.tot >= plusDagen(maandag, 4) };
}

export function eersteBijlesNa(bijlessen: Bijles[], dag: Dag): Bijles | null {
  return bijlessen.find((b) => b.datum > dag) ?? null;
}

export interface CoachDag {
  datum: Dag;
  gepland: number;
  klaar: number;
  teLaat: number;
  hulp: number;
}

/** Cijfers van één leerling voor één week (voor de coach). */
export function coachCijfers(taken: Taak[], status: Record<string, TaakStatus>, maandag: Dag, vandaag: Dag) {
  const dagen: CoachDag[] = weekDagen(maandag).map((datum) => {
    const v = taken.filter((t) => t.dag === datum);
    const st = (t: Taak) => status[t.id];
    return {
      datum,
      gepland: v.length,
      klaar: v.filter((t) => st(t)?.status === 'klaar').length,
      // Te laat: dag voorbij en niet klaar (de toets zelf telt niet: die gebeurt op school).
      teLaat: v.filter((t) => datum < vandaag && st(t)?.status !== 'klaar' && !isToetsItem(t)).length,
      hulp: v.filter((t) => st(t)?.hulp).length,
    };
  });
  const som = (k: keyof Omit<CoachDag, 'datum'>) => dagen.reduce((s, d) => s + d[k], 0);
  const totaal = { gepland: som('gepland'), klaar: som('klaar'), teLaat: som('teLaat'), hulp: som('hulp') };
  return { dagen, totaal };
}

/** Wie aandacht nodig heeft komt eerst: hulpvragen, dan te laat, dan het minst klaar. */
export function aandachtVolgorde(
  a: { naam: string; koppeling?: string; totaal: { gepland: number; klaar: number; teLaat: number; hulp: number } },
  b: typeof a
): number {
  // Zonder werkende agenda-link eerst: daar moet de coach iets doen.
  const score = (x: typeof a) => (x.koppeling && x.koppeling !== 'gekoppeld' ? 1000 : 0) + x.totaal.hulp * 3 + x.totaal.teLaat * 2;
  const ratio = (x: typeof a) => (x.totaal.gepland ? x.totaal.klaar / x.totaal.gepland : 1);
  return score(b) - score(a) || ratio(a) - ratio(b) || a.naam.localeCompare(b.naam, 'nl');
}

// ---------- Statussen ----------

export interface JournaalRegel {
  taakId: string;
  van: Status | null;
  naar: Status;
  hulp: boolean;
  /** Tijd op het toestel van de leerling. */
  ts: string;
  /** Tijd waarop de server het ontving. */
  ontvangen: string;
}

export interface StatusDoc {
  taken: Record<string, TaakStatus>;
  journaal: JournaalRegel[];
}

export const statusSleutel = (leerlingId: string, dag: Dag) => `${leerlingId}/${isoWeek(dag)}`;

export async function leesStatus(leerlingId: string, maandag: Dag): Promise<StatusDoc> {
  const doc = (await statusStore().get(statusSleutel(leerlingId, maandag), { type: 'json' })) as StatusDoc | null;
  return doc ?? { taken: {}, journaal: [] };
}

/**
 * Past een wijziging toe. Een oudere wijziging (bv. later doorgestuurd na een netwerkonderbreking)
 * overschrijft nooit een nieuwere.
 */
export function pasStatusToe(doc: StatusDoc, w: { taakId: string; status: Status; hulp: boolean; ts: string }, ontvangen: string): boolean {
  const huidig = doc.taken[w.taakId];
  if (huidig && huidig.ts >= w.ts) return false;
  doc.taken[w.taakId] = { ...huidig, status: w.status, hulp: w.hulp, ts: w.ts };
  doc.journaal.push({ taakId: w.taakId, van: huidig?.status ?? null, naar: w.status, hulp: w.hulp, ts: w.ts, ontvangen });
  if (doc.journaal.length > 1000) doc.journaal.splice(0, doc.journaal.length - 1000);
  return true;
}

// ---------- Met opslag ----------

interface Snapshot {
  gemaakt: string;
  taken: Taak[];
  buiten: Taak[];
}

export interface WeekData {
  maandag: Dag;
  taken: Taak[];
  buiten: Taak[];
  agenda: Agenda | null;
  bron: Bron | 'kopie';
  opgehaald: string | null;
}

/**
 * Taken van een week voor een leerling.
 * - Voorbije week: de bevroren kopie (zo blijft de geschiedenis leesbaar als Smartschool iets wijzigt).
 * - Deze en volgende weken: live berekend; de kopie wordt mee bijgewerkt.
 */
export async function takenVanWeek(
  l: Pick<Leerling, 'id'>,
  k: Koppeling | null,
  maandag: Dag,
  opties: { nu?: Date; alleenCache?: boolean } = {}
): Promise<WeekData> {
  const nu = opties.nu ?? new Date();
  const vandaag = dagInBrussel(nu);
  const voorbij = plusDagen(maandag, 6) < vandaag;
  const sleutel = `${l.id}/${isoWeek(maandag)}`;
  const kopie = (await snapshotStore().get(sleutel, { type: 'json' })) as Snapshot | null;

  let resultaat: Awaited<ReturnType<typeof agendaVan>> | null = null;
  try {
    resultaat = await agendaVan(l, k, { nu, alleenCache: opties.alleenCache });
  } catch (e) {
    if (!kopie) throw e;
  }

  if (voorbij && kopie) {
    return { maandag, taken: kopie.taken, buiten: kopie.buiten, agenda: resultaat?.item.agenda ?? null, bron: 'kopie', opgehaald: kopie.gemaakt };
  }
  if (!resultaat) {
    // Geen agenda maar wel een kopie van deze week: toon die.
    return { maandag, taken: kopie!.taken, buiten: kopie!.buiten, agenda: null, bron: 'oud', opgehaald: kopie!.gemaakt };
  }

  const { item, bron } = resultaat;
  const alle = plan(item.agenda.opdrachten, { tijden, evaluaties: item.agenda.evaluaties, eersteGezien: item.gezien });
  const { taken, buiten } = splitsWeek(alle, maandag);

  // Kopie bijwerken als er iets veranderde (alleen met verse gegevens).
  if (bron !== 'oud' && JSON.stringify(kopie?.taken) !== JSON.stringify(taken)) {
    await snapshotStore().setJSON(sleutel, { gemaakt: nu.toISOString(), taken, buiten } satisfies Snapshot);
  }
  return { maandag, taken, buiten, agenda: item.agenda, bron, opgehaald: item.opgehaald };
}

export function bijlesInfo(agenda: Agenda | null, nu: Date) {
  const b = agenda ? volgendeBijles(agenda.bijlessen, nu) : null;
  return b ? { datum: b.datum, tijd: b.tijd ?? null } : null;
}

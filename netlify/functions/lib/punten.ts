// Punten van toetsen (ingevuld door de leerling of een begeleider), rapportpunten en notities.
// Bovenaan zuivere functies (getest), onderaan de opslag.
import { plusDagen, type Dag } from '../../../shared/datum';
import type { TypeSleutel } from '../../../shared/types';
import { leesArchief, samenvoegen } from './archief';
import type { Agenda, Opdracht } from './ics-parser';
import { echtType } from './planner';
import { begeleidingStore, puntenStore } from './stores';

/** Opdrachten die een punt kunnen krijgen. */
export const MET_PUNT: TypeSleutel[] = ['kleineToets', 'groteToets', 'examen', 'presentatie', 'taak'];
/** Waarvoor we de leerling actief om een punt vragen. */
export const VRAAG_PUNT: TypeSleutel[] = ['kleineToets', 'groteToets', 'examen', 'presentatie'];

export interface Punt {
  punt: number;
  max: number;
  door: 'leerling' | 'coach';
  /** Voornaam van de begeleider (bij door = coach). */
  wie: string | null;
  op: string;
  vak: string;
  titel: string;
  datum: Dag;
  type: TypeSleutel;
}

export type RapportPeriode = 'kerst' | 'pasen' | 'juni';
export const PERIODES: RapportPeriode[] = ['kerst', 'pasen', 'juni'];

export interface RapportPunt {
  vak: string;
  periode: RapportPeriode;
  procent: number;
  wie: string;
  op: string;
}

export interface PuntenDoc {
  toetsen: Record<string, Punt>;
  /** Toetsen waarvoor de leerling zei: "er is geen punt". */
  geenPunt: Record<string, true>;
  /** Sleutel: "<periode>|<vak>". */
  rapport: Record<string, RapportPunt>;
}

export const leegPuntenDoc = (): PuntenDoc => ({ toetsen: {}, geenPunt: {}, rapport: {} });

/** "14,5" of 14.5 → 14.5; afgerond op 0,5. null als het geen getal is. */
export function leesGetal(v: unknown): number | null {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim().replace(',', '.') : '';
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 2) / 2;
}

export function geldigPunt(punt: unknown, max: unknown): { punt: number; max: number } | null {
  const p = leesGetal(punt);
  const m = leesGetal(max);
  if (p === null || m === null || m <= 0 || m > 1000 || p > m) return null;
  return { punt: p, max: m };
}

export function geldigProcent(v: unknown): number | null {
  const p = leesGetal(v);
  return p === null || p > 100 ? null : p;
}

export const procentVan = (p: { punt: number; max: number }) => Math.round((p.punt / p.max) * 1000) / 10;

export type Trend = 'beter' | 'slechter' | 'gelijk' | null;

/** Gemiddelde % per vak, en of het laatste punt beter of slechter is dan de vorige (± 5 punten = gelijk). */
export function perVak(doc: PuntenDoc): Record<string, { procent: number; aantal: number; trend: Trend }> {
  const groepen = new Map<string, Punt[]>();
  for (const p of Object.values(doc.toetsen)) groepen.set(p.vak, [...(groepen.get(p.vak) ?? []), p]);
  const uit: Record<string, { procent: number; aantal: number; trend: Trend }> = {};
  for (const [vak, lijst] of groepen) {
    lijst.sort((a, b) => a.datum.localeCompare(b.datum));
    const pct = lijst.map(procentVan);
    const gem = pct.reduce((s, x) => s + x, 0) / pct.length;
    let trend: Trend = null;
    if (pct.length >= 2) {
      const vorige = pct.slice(0, -1).reduce((s, x) => s + x, 0) / (pct.length - 1);
      const laatste = pct[pct.length - 1];
      trend = laatste >= vorige + 5 ? 'beter' : laatste <= vorige - 5 ? 'slechter' : 'gelijk';
    }
    uit[vak] = { procent: Math.round(gem), aantal: lijst.length, trend };
  }
  return uit;
}

export interface PuntToets {
  uid: string;
  vak: string;
  titel: string;
  datum: Dag;
  type: TypeSleutel;
}

/** Voorbije opdrachten die een punt kunnen krijgen (nieuwste eerst). */
export function voorbijeToetsen(opdrachten: Opdracht[], evaluaties: Agenda['evaluaties'], vandaag: Dag, sinds: Dag): PuntToets[] {
  return opdrachten
    .map((o) => ({ uid: o.uid, vak: o.vak, titel: o.titel, datum: o.datum, type: echtType(o, evaluaties) }))
    .filter((o) => MET_PUNT.includes(o.type) && o.datum <= vandaag && o.datum >= sinds)
    .sort((a, b) => b.datum.localeCompare(a.datum) || a.titel.localeCompare(b.titel, 'nl'));
}

/** Toetsen van de laatste `dagen` dagen waarvoor de leerling nog geen punt gaf (en niet "geen punt" zei). */
export function openToetsen(toetsen: PuntToets[], doc: PuntenDoc, vandaag: Dag, dagen: number): PuntToets[] {
  const grens = plusDagen(vandaag, -dagen);
  return toetsen.filter((t) => VRAAG_PUNT.includes(t.type) && t.datum < vandaag && t.datum >= grens && !doc.toetsen[t.uid] && !doc.geenPunt[t.uid]);
}

/** Laatste laag punt (< 50 %) van de laatste 30 dagen, voor het groepsoverzicht. */
export function laagPunt(doc: PuntenDoc | null, vandaag: Dag): { vak: string; tekst: string } | null {
  if (!doc) return null;
  const grens = plusDagen(vandaag, -30);
  const laag = Object.values(doc.toetsen)
    .filter((p) => p.datum >= grens && procentVan(p) < 50)
    .sort((a, b) => b.datum.localeCompare(a.datum))[0];
  return laag ? { vak: laag.vak, tekst: `${laag.punt}/${laag.max}` } : null;
}

// ---------- Opslag ----------

export async function leesPunten(leerlingId: string): Promise<PuntenDoc> {
  const d = (await puntenStore().get(leerlingId, { type: 'json' })) as Partial<PuntenDoc> | null;
  return { ...leegPuntenDoc(), ...(d ?? {}) };
}

export async function bewaarPunten(leerlingId: string, doc: PuntenDoc): Promise<void> {
  await puntenStore().setJSON(leerlingId, doc);
}

/** Alle gekende opdrachten van de leerling (archief + bewaarde agenda), zonder Smartschool te lezen. */
export async function bekendeOpdrachten(leerlingId: string, agenda: Agenda | null): Promise<Opdracht[]> {
  return samenvoegen(await leesArchief(leerlingId), agenda?.opdrachten ?? []);
}

// ---------- Notities (alle begeleiders lezen alles; de leerling nooit) ----------

export interface Notitie {
  id: string;
  tekst: string;
  /** Voornaam van de begeleider. */
  wie: string;
  /** Coach-id (geen naam): wie mag wissen. */
  door: string;
  op: string;
}

export const MAX_NOTITIE = 2000;

export async function leesNotities(leerlingId: string): Promise<Notitie[]> {
  return ((await begeleidingStore().get(`notities/${leerlingId}`, { type: 'json' })) as Notitie[] | null) ?? [];
}

export async function bewaarNotities(leerlingId: string, lijst: Notitie[]): Promise<void> {
  await begeleidingStore().setJSON(`notities/${leerlingId}`, lijst.slice(-500));
}

// Praten met de server + alles wat op het toestel bewaard wordt.
import type { Dag } from '../shared/datum';
import type { Periode, Status, Taak, TaakStatus } from '../shared/types';

// ---------- Sessie ----------

export type KoppelStaat = 'gekoppeld' | 'ontbreekt' | 'werkt-niet';

export interface Sessie {
  jeton: string;
  rol: 'leerling' | 'coach';
  voornaam: string;
  initialen: string;
  /** Alleen bij een leerling: staat van de agenda-link bij het aanmelden. */
  koppeling?: KoppelStaat;
}

const SESSIE = 'mijn-taken:sessie';

export function leesSessie(): Sessie | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSIE) ?? 'null');
    return s?.jeton && s?.rol ? s : null;
  } catch {
    return null;
  }
}

export function bewaarSessie(s: Sessie) {
  localStorage.setItem(SESSIE, JSON.stringify(s));
}

/** Afmelden: wist ook de bewaarde weken en wachtrij van dit toestel. */
export function wisSessie() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('mijn-taken:')) localStorage.removeItem(k);
}

export class NietAangemeld extends Error {}
export class GeenNetwerk extends Error {}
export class ServerFout extends Error {
  constructor(public status: number, public code?: string) {
    super(code ?? `fout ${status}`);
  }
}

async function verzoek(pad: string, init: RequestInit = {}): Promise<Response> {
  const s = leesSessie();
  const headers = new Headers(init.headers);
  if (s) headers.set('Authorization', `Bearer ${s.jeton}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  let r: Response;
  try {
    r = await fetch(pad, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new GeenNetwerk();
  }
  if (r.status === 401 && pad !== '/api/login') throw new NietAangemeld();
  if (!r.ok) {
    const code = await r.json().then((d) => d?.fout).catch(() => undefined);
    throw new ServerFout(r.status, code);
  }
  return r;
}

// ---------- Aanmelden ----------

export async function login(voornaam: string, achternaam: string, code: string): Promise<Sessie> {
  const r = await verzoek('/api/login', { method: 'POST', body: JSON.stringify({ voornaam, achternaam, code }) }).catch((e) => {
    if (e instanceof ServerFout && e.status === 401) throw new ServerFout(401, 'klopt-niet');
    throw e;
  });
  const s = (await r.json()) as Sessie;
  bewaarSessie(s);
  return s;
}

export async function ik(): Promise<{ rol: 'leerling' | 'coach'; voornaam: string; koppeling?: KoppelStaat }> {
  return (await verzoek('/api/ik')).json();
}

// ---------- Agenda koppelen (leerling) ----------

/**
 * Stuurt de geplakte Smartschool-link naar de server. De link wordt daar gecontroleerd en bewaard,
 * en komt nooit meer terug naar het toestel.
 * Fouten: ServerFout met code 'ongeldig' | 'te-veel' | 'smartschool-onbereikbaar', of GeenNetwerk.
 */
export async function koppel(link: string): Promise<{ aantal: number }> {
  return (await verzoek('/api/koppel', { method: 'POST', body: JSON.stringify({ link }) })).json();
}

// ---------- Week (leerling) ----------

export interface WeekAntwoord {
  week: { start: Dag; eind: Dag; iso: string; label: string; vandaag: Dag };
  leerling: { voornaam: string; initialen: string; groep: string | null };
  bron: { status: 'live' | 'cache' | 'oud' | 'kopie'; opgehaald: string | null };
  koppeling: KoppelStaat;
  dagen: { datum: Dag; minuten: number; toetsdag: boolean; aantal: number }[];
  taken: Taak[];
  buiten: Taak[];
  status: Record<string, TaakStatus>;
  volgendeBijles: { datum: Dag; tijd: string | null } | null;
  vakantie: (Periode & { heleWeek: boolean; terugNaarBijles: { datum: Dag; tijd: string | null } | null }) | null;
  examenperiode: Periode | null;
  druk: { toetsen: number } | null;
  /** Toetsen van de laatste 3 weken zonder punt. */
  puntenOpen?: number;
}

const weekSleutel = (start: Dag) => `mijn-taken:week:${start}`;

export function bewaardeWeek(start: Dag): (WeekAntwoord & { _bewaard: string }) | null {
  try {
    return JSON.parse(localStorage.getItem(weekSleutel(start)) ?? 'null');
  } catch {
    return null;
  }
}

export async function haalWeek(start: Dag): Promise<WeekAntwoord> {
  const w = (await (await verzoek(`/api/week?start=${start}`)).json()) as WeekAntwoord;
  try {
    localStorage.setItem(weekSleutel(start), JSON.stringify({ ...w, _bewaard: new Date().toISOString() }));
    ruimWekenOp();
  } catch {
    /* toestel vol: niet erg */
  }
  return w;
}

/** Na een nieuwe of gewiste agenda-link: oude weken op dit toestel weggooien. */
export function wisBewaardeWeken() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('mijn-taken:week:')) localStorage.removeItem(k);
}

/** Houdt maximaal 6 bewaarde weken bij. */
function ruimWekenOp() {
  const weken = Object.keys(localStorage).filter((k) => k.startsWith('mijn-taken:week:')).sort();
  for (const k of weken.slice(0, Math.max(0, weken.length - 6))) localStorage.removeItem(k);
}

// ---------- Statussen: meteen tonen, later versturen als het netwerk wegvalt ----------

export interface Wijziging {
  taakId: string;
  dag: Dag;
  status: Status;
  hulp: boolean;
  ts: string;
}

const WACHTRIJ = 'mijn-taken:wachtrij';

export function wachtrij(): Wijziging[] {
  try {
    return JSON.parse(localStorage.getItem(WACHTRIJ) ?? '[]');
  } catch {
    return [];
  }
}

function zetWachtrij(lijst: Wijziging[]) {
  localStorage.setItem(WACHTRIJ, JSON.stringify(lijst));
}

/** Voegt een wijziging toe (per taak alleen de laatste) en probeert meteen te versturen. */
export function bewaarStatus(w: Wijziging): Promise<void> {
  zetWachtrij([...wachtrij().filter((x) => x.taakId !== w.taakId), w]);
  return verstuurWachtrij();
}

let bezig: Promise<void> | null = null;

export function verstuurWachtrij(): Promise<void> {
  if (bezig) return bezig;
  bezig = (async () => {
    // Telkens opnieuw lezen: wat tijdens het versturen getikt wordt, gaat in dezelfde ronde mee.
    const geprobeerd = new Set<string>();
    for (;;) {
      const w = wachtrij().find((x) => !geprobeerd.has(x.taakId + '|' + x.ts));
      if (!w) break;
      geprobeerd.add(w.taakId + '|' + w.ts);
      try {
        await verzoek('/api/status', { method: 'POST', body: JSON.stringify(w) });
      } catch (e) {
        if (e instanceof GeenNetwerk || (e instanceof ServerFout && e.status >= 500)) return; // later opnieuw
        if (e instanceof NietAangemeld) return;
        // 400: ongeldige wijziging → weggooien
      }
      // Alleen deze wijziging weghalen (er kan intussen een nieuwere zijn).
      zetWachtrij(wachtrij().filter((x) => !(x.taakId === w.taakId && x.ts === w.ts)));
    }
  })().finally(() => {
    // Pas hier vrijgeven: met een lege wachtrij loopt de functie synchroon af,
    // en een `finally` binnenin zou vóór de toewijzing hierboven lopen.
    bezig = null;
  });
  return bezig;
}

let gestart = false;
/** Stuurt de wachtrij opnieuw bij terugkeer van het netwerk, bij terugkomen in de app en elke 30 s. */
export function startWachtrij() {
  if (gestart) return;
  gestart = true;
  addEventListener('online', () => void verstuurWachtrij());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void verstuurWachtrij());
  setInterval(() => wachtrij().length && void verstuurWachtrij(), 30_000);
  void verstuurWachtrij();
}

// ---------- Coach ----------

export interface CoachDag {
  datum: Dag;
  gepland: number;
  klaar: number;
  teLaat: number;
  hulp: number;
}
export type Kleur = 'groen' | 'oranje' | 'rood' | 'grijs';

export interface CoachRij {
  id: string;
  naam: string;
  initialen: string;
  groep: string | null;
  klas: string | null;
  /** Focusvakken met hun kleur voor deze week (leeg = nog niet gekozen). */
  focus: { vak: string; kleur: Kleur; hulp?: number }[];
  /** Laatste punt onder 50 % van de laatste 30 dagen. */
  laagPunt: { vak: string; tekst: string } | null;
  dagen: CoachDag[];
  totaal: { gepland: number; klaar: number; teLaat: number; hulp: number };
  bron: string;
  opgehaald: string | null;
  koppeling: KoppelStaat;
  fout?: boolean;
}
export interface CoachAntwoord {
  week: { start: Dag; eind: Dag; iso: string; label: string; vandaag: Dag };
  /** groepen = null: de coördinator, die iedereen ziet. */
  coach: { voornaam: string; groepen: string[] | null };
  opgehaald: string | null;
  kerncijfers: { leerlingen: number; gepland: number; klaar: number; teLaat: number; hulp: number; zonderLink: number };
  rijen: CoachRij[];
}

export async function haalCoach(start: Dag): Promise<CoachAntwoord> {
  return (await verzoek(`/api/coach?start=${start}`)).json();
}

/** Wist de agenda-link van een leerling (alleen coach). */
export async function wisKoppelingVan(leerlingId: string): Promise<void> {
  await verzoek('/api/coach/koppeling', { method: 'POST', body: JSON.stringify({ leerlingId, actie: 'wissen' }) });
}

// ---------- Leerlingfiche (coach) ----------

export interface Cijfers {
  gepland: number;
  volgensPlanning: number;
  deadlineVoorbij: number;
  opTijd: number;
  nietBegonnen: number;
  hulp: number;
}
export interface FicheItem {
  uid: string;
  type: Exclude<import('../shared/types').Soort, 'studeren'>;
  titel: string;
  beschrijving: string;
  datum: Dag;
  status: Status | null;
  klaarOp: Dag | null;
  hulp: boolean;
  momenten: { klaar: number; totaal: number } | null;
  teLaat: boolean;
}
export interface SemesterVak {
  vak: string;
  taken: number;
  kleineToetsen: number;
  groteToetsen: number;
  examens: number;
  anders: number;
  onderwerpen: { datum: Dag; type: FicheItem['type']; titel: string }[];
}
export interface Fiche {
  vandaag: Dag;
  opvolgingStart: Dag;
  leerling: {
    id: string;
    voornaam: string;
    naam: string;
    klas: string | null;
    groep: string | null;
    koppeling: KoppelStaat;
    bijles: { datum: Dag; tijd: string | null } | null;
    opgehaald: string | null;
  };
  focus: { vakken: string[]; gekozen: boolean; door: string | null; op: string | null };
  vakken: string[];
  opvolging: Record<string, { weken: (Cijfers & { maandag: Dag; kleur: Kleur })[]; totaal: Cijfers & { kleur: Kleur } }>;
  perVak: Record<string, { binnenkort: FicheItem[]; gehad: FicheItem[] }>;
  semester1: { van: Dag; tot: Dag; vanaf: Dag | null; vakken: SemesterVak[] };
  punten: {
    toetsen: (PuntToets & { punt: PuntInfo | null })[];
    perVak: Record<string, { procent: number; aantal: number; trend: Trend }>;
    rapport: RapportPunt[];
  };
  notities: Notitie[];
}

export interface PuntInfo {
  punt: number;
  max: number;
  door: 'leerling' | 'coach';
  wie: string | null;
  op: string;
  vak: string;
  titel: string;
  datum: Dag;
  type: FicheItem['type'];
}
export type RapportPeriode = 'kerst' | 'pasen' | 'juni';
export interface RapportPunt {
  vak: string;
  periode: RapportPeriode;
  procent: number;
  wie: string;
  op: string;
}
export type Trend = 'beter' | 'slechter' | 'gelijk' | null;
export interface PuntToets {
  uid: string;
  vak: string;
  titel: string;
  datum: Dag;
  type: FicheItem['type'];
}
export interface Notitie {
  id: string;
  tekst: string;
  wie: string;
  op: string;
  eigen: boolean;
}

export async function haalFiche(id: string): Promise<Fiche> {
  return (await verzoek(`/api/coach/leerling?id=${encodeURIComponent(id)}`)).json();
}

/** Punt van een toets invullen (null = wissen), door een begeleider. */
export async function bewaarCoachPunt(leerlingId: string, uid: string, p: { punt: number; max: number } | null): Promise<void> {
  await verzoek('/api/coach/punt', { method: 'POST', body: JSON.stringify({ leerlingId, soort: 'toets', uid, ...(p ?? { wis: true }) }) });
}

/** Rapportpunt (procent; null = wissen). */
export async function bewaarRapport(leerlingId: string, periode: RapportPeriode, vak: string, procent: number | null): Promise<void> {
  await verzoek('/api/coach/punt', {
    method: 'POST',
    body: JSON.stringify({ leerlingId, soort: 'rapport', periode, vak, ...(procent === null ? { wis: true } : { procent }) }),
  });
}

export async function bewaarNotitie(leerlingId: string, tekst: string): Promise<void> {
  await verzoek('/api/coach/notitie', { method: 'POST', body: JSON.stringify({ leerlingId, tekst }) });
}

export async function wisNotitie(leerlingId: string, id: string): Promise<void> {
  await verzoek('/api/coach/notitie', { method: 'POST', body: JSON.stringify({ leerlingId, wis: id }) });
}

// ---------- Mijn punten (leerling) ----------

export interface MijnPunten {
  vandaag: Dag;
  open: PuntToets[];
  punten: (PuntInfo & { uid: string })[];
  perVak: Record<string, { procent: number; aantal: number; trend: Trend }>;
  rapport: RapportPunt[];
}

export async function haalMijnPunten(): Promise<MijnPunten> {
  return (await verzoek('/api/punten')).json();
}

/** Eigen punt: invullen, wissen (wis) of "er is geen punt" (geenPunt). */
export async function bewaarMijnPunt(uid: string, actie: { punt: number; max: number } | { wis: true } | { geenPunt: true }): Promise<void> {
  await verzoek('/api/punten', { method: 'POST', body: JSON.stringify({ uid, ...actie }) });
}

/** Focusvakken bewaren (max. 3; leeg = terug naar het voorstel). */
export async function bewaarFocus(leerlingId: string, vakken: string[]): Promise<void> {
  await verzoek('/api/coach/focus', { method: 'POST', body: JSON.stringify({ leerlingId, vakken }) });
}

// ---------- Per vak (coach) ----------

export interface PerVakOpdracht {
  datum: Dag;
  type: FicheItem['type'];
  titel: string;
  beschrijving: string;
  leerlingen: { id: string; naam: string; focus: boolean; status: Status | null; hulp: boolean; momenten: { klaar: number; totaal: number } | null }[];
}
export interface PerVakAntwoord {
  vandaag: Dag;
  tot: Dag;
  coach: { voornaam: string; groepen: string[] | null };
  leerlingen: number;
  zonderAgenda: number;
  groepen: { vak: string; focusLeerlingen: number; opdrachten: PerVakOpdracht[] }[];
}

export async function haalPerVak(): Promise<PerVakAntwoord> {
  return (await verzoek('/api/coach/vakken')).json();
}

/** CSV downloaden (met het jeton, dus via fetch en niet via een gewone link). */
export async function downloadCsv(start: Dag, iso: string) {
  const blob = await (await verzoek(`/api/coach?start=${start}&formaat=csv`)).blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `overzicht-${iso}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

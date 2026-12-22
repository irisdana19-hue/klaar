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
export interface CoachRij {
  id: string;
  naam: string;
  initialen: string;
  groep: string | null;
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

// Leest een Smartschool-agenda (ICS) en houdt ALLEEN bij wat de app toont.
// Namen van leerkrachten, klassen, lokalen en lesinhoud worden nooit doorgegeven.
import ICAL from 'ical.js';
import { dagInBrussel, plusDagen, uurInBrussel, type Dag } from '../../../shared/datum';
import type { Periode, TypeSleutel } from '../../../shared/types';
import { vakNaam } from '../../../shared/vakken';

/** Een opdracht of toets uit Smartschool. */
export interface Opdracht {
  uid: string;
  type: TypeSleutel;
  /** Opdrachttype zoals in Smartschool ("Kleine toets", "Taak", ...). */
  typeRuw: string;
  vak: string;
  titel: string;
  beschrijving: string;
  /** Dag waarop het af moet / de toets is (Brussel). */
  datum: Dag;
  /** Uur ("08:25"), als het een tijdstip had. */
  tijd?: string;
}

export interface Bijles {
  datum: Dag;
  tijd?: string;
  /** ISO-tijdstip, om te sorteren en "volgende bijles" te vinden. */
  start: string;
}

export interface Agenda {
  opdrachten: Opdracht[];
  bijlessen: Bijles[];
  vakanties: Periode[];
  evaluaties: Periode[];
}

export interface ParseOpties {
  /** Herhalende afspraken (bv. wekelijkse bijles) worden tussen deze dagen uitgerold. */
  van: Dag;
  tot: Dag;
  /** "kleine toets" → "kleineToets" (uit config/tijden.json). Onbekend → "taak". */
  typeAliassen: Record<string, string>;
}

const TYPES: TypeSleutel[] = ['meebrengen', 'kleineToets', 'groteToets', 'taak', 'lectuur', 'presentatie', 'examen'];

// Regels in DESCRIPTION die we wegfilteren (technisch of persoonsgegevens).
const VELD = /^\s*(opdrachttype|vakken|vak|leerkrachten|leerkracht|klassen|klas|lokalen|lokaal|groepen|groep)\s*:\s*(.*)$/i;

/** Maakt van DESCRIPTION gewone tekst (Smartschool kan HTML gebruiken). */
function gewoneTekst(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

interface Velden {
  opdrachttype?: string;
  vakken?: string;
  heeftLeerkrachten: boolean;
  rest: string;
}

function leesBeschrijving(desc: string): Velden {
  const v: Velden = { heeftLeerkrachten: false, rest: '' };
  const rest: string[] = [];
  for (const regel of gewoneTekst(desc).split('\n')) {
    const m = regel.match(VELD);
    if (!m) {
      rest.push(regel.trim());
      continue;
    }
    const sleutel = m[1].toLowerCase();
    const waarde = m[2].trim();
    if (sleutel === 'opdrachttype') v.opdrachttype = waarde;
    else if (sleutel === 'vakken' || sleutel === 'vak') v.vakken = waarde;
    else if (sleutel.startsWith('leerkracht')) v.heeftLeerkrachten = true;
    // klassen, lokalen, groepen: bewust weggegooid
  }
  v.rest = rest.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return v;
}

function typeVan(ruw: string, aliassen: Record<string, string>): TypeSleutel {
  const t = aliassen[ruw.trim().toLowerCase()];
  return TYPES.includes(t as TypeSleutel) ? (t as TypeSleutel) : 'taak';
}

/** "Kleine toets: Woordjes les 5" → "Woordjes les 5" */
function titelZonderType(summary: string, typeRuw: string, aliassen: Record<string, string>): string {
  const s = summary.trim();
  const m = s.match(/^([^:]{1,30}):\s*(.+)$/);
  if (m) {
    const prefix = m[1].trim().toLowerCase();
    if (prefix === typeRuw.trim().toLowerCase() || prefix in aliassen) return m[2].trim();
  }
  return s;
}

/** Eerste vak uit "Wiskunde, Frans" → officiële naam als we die kennen. */
function vakUit(vakken: string | undefined): string {
  const eerste = (vakken ?? '').split(/[,;/]/)[0].trim();
  if (!eerste) return 'Ander vak';
  return vakNaam(eerste) ?? eerste;
}

interface Moment {
  datum: Dag;
  tijd?: string;
  iso: string;
}

/** Zet een ICAL-tijd om naar een dag en uur in Brussel. */
function moment(t: ICAL.Time): Moment {
  const pad = (n: number) => String(n).padStart(2, '0');
  const lokaleDag = `${t.year}-${pad(t.month)}-${pad(t.day)}`;
  if (t.isDate) return { datum: lokaleDag, iso: lokaleDag + 'T00:00:00' };
  const tzid = t.zone?.tzid;
  if (!tzid || tzid === 'floating') {
    // Geen tijdzone gekend: we nemen aan dat het al Brusselse tijd is.
    const tijd = `${pad(t.hour)}:${pad(t.minute)}`;
    return { datum: lokaleDag, tijd, iso: `${lokaleDag}T${tijd}:00` };
  }
  const d = t.toJSDate();
  return { datum: dagInBrussel(d), tijd: uurInBrussel(d), iso: d.toISOString() };
}

/** Periode van een (meerdaagse) afspraak; DTEND van een hele-dag-afspraak telt niet mee. */
function periode(start: ICAL.Time, eind: ICAL.Time | null, titel: string): Periode {
  const van = moment(start).datum;
  let tot = van;
  if (eind) {
    const e = moment(eind);
    tot = eind.isDate ? plusDagen(e.datum, -1) : e.datum;
    if (tot < van) tot = van;
  }
  return { titel, van, tot };
}

export function parseIcs(tekst: string, opties: ParseOpties): Agenda {
  const agenda: Agenda = { opdrachten: [], bijlessen: [], vakanties: [], evaluaties: [] };
  const kal = new ICAL.Component(ICAL.parse(tekst));

  for (const tz of kal.getAllSubcomponents('vtimezone')) {
    const id = tz.getFirstPropertyValue('tzid');
    if (typeof id === 'string' && !ICAL.TimezoneService.has(id)) ICAL.TimezoneService.register(tz);
  }

  // Uitzonderingen op herhalende afspraken bij hun reeks voegen.
  const vevents = kal.getAllSubcomponents('vevent');
  const reeksen = new Map<string, ICAL.Event>();
  const uitzonderingen: ICAL.Component[] = [];
  for (const c of vevents) {
    if (c.hasProperty('recurrence-id')) uitzonderingen.push(c);
    else {
      const ev = new ICAL.Event(c);
      if (ev.isRecurring()) reeksen.set(ev.uid, ev);
    }
  }
  for (const c of uitzonderingen) {
    const reeks = reeksen.get(String(c.getFirstPropertyValue('uid')));
    if (reeks) reeks.relateException(c);
  }

  const verwerk = (ev: ICAL.Event, start: ICAL.Time, eind: ICAL.Time | null, uid: string) => {
    const comp = ev.component;
    const status = String(comp.getFirstPropertyValue('status') ?? '').toUpperCase();
    if (status === 'CANCELLED') return;

    const summary = (ev.summary ?? '').trim();
    const laag = summary.toLowerCase();
    if (!summary || laag.startsWith('leeg moment')) return;

    // Bijles van de vzw
    if (/^bijles\b/i.test(summary)) {
      const m = moment(start);
      agenda.bijlessen.push({ datum: m.datum, tijd: m.tijd, start: m.iso });
      return;
    }

    // Vakantie: hele-dag-afspraak met "vakantie" in de titel
    if (start.isDate && laag.includes('vakantie')) {
      agenda.vakanties.push(periode(start, eind, summary));
      return;
    }

    // Examenperiode
    if (/\bevaluaties?\b/i.test(summary)) {
      agenda.evaluaties.push(periode(start, eind, summary));
      return;
    }

    // Opdracht of toets: DESCRIPTION bevat "Opdrachttype:"
    const velden = leesBeschrijving(ev.description ?? '');
    if (!velden.opdrachttype) return; // lesinhoud en de rest: niet in v1

    const m = moment(start);
    agenda.opdrachten.push({
      uid,
      type: typeVan(velden.opdrachttype, opties.typeAliassen),
      typeRuw: velden.opdrachttype,
      vak: vakUit(velden.vakken),
      titel: titelZonderType(summary, velden.opdrachttype, opties.typeAliassen),
      beschrijving: velden.rest,
      datum: m.datum,
      tijd: m.tijd,
    });
  };

  const vanaf = ICAL.Time.fromDateString(opties.van);
  const tot = opties.tot;

  for (const c of vevents) {
    if (c.hasProperty('recurrence-id')) continue; // zit in de reeks
    const ev = new ICAL.Event(c);
    const uid = ev.uid || `zonder-uid-${agenda.opdrachten.length}`;
    if (!ev.isRecurring()) {
      verwerk(ev, ev.startDate, ev.endDate ?? null, uid);
      continue;
    }
    const it = ev.iterator();
    for (let n = 0, volgende = it.next(); volgende && n < 2000; n++, volgende = it.next()) {
      const det = ev.getOccurrenceDetails(volgende);
      const dag = moment(det.startDate).datum;
      if (dag > tot) break;
      if (det.startDate.compare(vanaf) < 0 && dag < opties.van) continue;
      verwerk(det.item, det.startDate, det.endDate, `${uid}@${dag}`);
    }
  }

  agenda.opdrachten.sort((a, b) => (a.datum + (a.tijd ?? '')).localeCompare(b.datum + (b.tijd ?? '')) || a.uid.localeCompare(b.uid));
  agenda.bijlessen.sort((a, b) => a.start.localeCompare(b.start));
  return agenda;
}

/** Eerstvolgende bijles vanaf een moment (of null). */
export function volgendeBijles(bijlessen: Bijles[], nu: Date): Bijles | null {
  const vandaag = dagInBrussel(nu);
  const uur = uurInBrussel(nu);
  return (
    bijlessen.find((b) => b.datum > vandaag || (b.datum === vandaag && (b.tijd ?? '23:59') >= uur)) ?? null
  );
}

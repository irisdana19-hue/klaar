// Gedeelde types tussen server en browser. Bevat GEEN gevoelige gegevens.
import type { Dag } from './datum';

export type TypeSleutel =
  | 'meebrengen'
  | 'kleineToets'
  | 'groteToets'
  | 'taak'
  | 'lectuur'
  | 'presentatie'
  | 'examen';

/** Soort taak zoals getoond: een opdrachttype, of een studeermoment voor een toets. */
export type Soort = TypeSleutel | 'studeren';

export type Status = 'todo' | 'bezig' | 'klaar';

/** Eén taak in "Mijn week": een opdracht of een (studeer)moment. */
export interface Taak {
  /** Stabiel: UID uit Smartschool, plus "#n" voor moment n. */
  id: string;
  soort: Soort;
  vak: string;
  titel: string;
  /** Uitleg van de leerkracht (zonder namen, klassen of technische regels). */
  beschrijving: string;
  /** Dag waarop het gepland staat. */
  dag: Dag;
  /** Dag waarop het af moet / de toets is. */
  deadline: Dag;
  /** Geschatte tijd in minuten (0 voor de toets zelf: "Op school"). */
  minuten: number;
  /** Rand in de vakkleur (grote toets, examen, presentatie). */
  groot?: boolean;
  /** Voor een werk in delen (lectuur): deel/van. */
  deel?: number;
  van?: number;
  /** Bij een studeermoment: de toets waarvoor het is. */
  voor?: { id: string; soort: TypeSleutel; titel: string; deel: number; van: number; tip?: string };
  // ---- Ruimte voor later (niet in v1) ----
  /** 'ics' = uit Smartschool; 'handmatig' = later zelf toegevoegd. */
  bron?: 'ics' | 'handmatig';
}

export interface Periode {
  titel: string;
  van: Dag;
  /** Laatste dag (inbegrepen). */
  tot: Dag;
}

export interface TaakStatus {
  status: Status;
  hulp: boolean;
  /** ISO-tijdstip van de laatste wijziging. */
  ts: string;
  // Ruimte voor later: echt bestede tijd.
  minutenBesteed?: number;
}

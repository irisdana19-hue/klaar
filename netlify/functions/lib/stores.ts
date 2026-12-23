// Toegang tot Netlify Blobs. Alle stores zijn privé (enkel leesbaar door onze functies).
import { getStore } from '@netlify/blobs';

/** Configuratie: de lijst van leerlingen (met gehashte codes). */
export const configStore = () => getStore({ name: 'config', consistency: 'strong' });
/** Laatst gelezen agenda per leerling (al gefilterd, nooit de ruwe ICS). */
export const icsCacheStore = () => getStore({ name: 'ics-cache', consistency: 'strong' });
/** Statussen + logboek, per leerling en per ISO-week. */
export const statusStore = () => getStore({ name: 'status', consistency: 'strong' });
/** Bevroren taken van voorbije weken. */
export const snapshotStore = () => getStore({ name: 'snapshots', consistency: 'strong' });
/** Mislukte aanmeldpogingen (sleutel = hash van de naam). */
export const ratelimitStore = () => getStore({ name: 'ratelimit', consistency: 'strong' });

/** Agenda-links per leerling (zie lib/link.mjs). Nooit naar de browser. */
export const koppelStore = () => getStore({ name: 'koppelingen', consistency: 'strong' });

/** Alle opdrachten die ooit gezien werden, per leerling (de geschiedenis voor de coach). */
export const archiefStore = () => getStore({ name: 'archief', consistency: 'strong' });

/** Wat de begeleiders bijhouden per leerling: focusvakken (focus/<id>) en notities (notities/<id>). */
export const begeleidingStore = () => getStore({ name: 'begeleiding', consistency: 'strong' });

/** Punten van toetsen en rapportpunten, per leerling. */
export const puntenStore = () => getStore({ name: 'punten', consistency: 'strong' });

export const ALLE_STORES = ['config', 'koppelingen', 'ics-cache', 'status', 'snapshots', 'ratelimit', 'archief', 'begeleiding', 'punten'] as const;

export interface Leerling {
  id: string;
  voornaam: string;
  achternaam: string;
  naamSleutel: string;
  codeHash: string;
  /** Alleen in oude lijsten: wordt bij het eerste gebruik naar "koppelingen" overgezet. */
  icsUrl?: string;
  /** Verhogen = alle toestellen van deze leerling afmelden (gebeurt bij een nieuwe code). */
  tokenVersie: number;
  groep?: string;
  /** Klas van de naschoolse begeleiding (bv. "Zuid - Middel 3"): bepaalt welke coach de leerling ziet. */
  klas?: string;
}

let cache: { tijd: number; lijst: Leerling[] } | null = null;

/** Leest de leerlingenlijst (30 s in het geheugen van de functie). */
export async function leerlingen(): Promise<Leerling[]> {
  if (cache && Date.now() - cache.tijd < 30_000) return cache.lijst;
  const lijst = ((await configStore().get('leerlingen', { type: 'json' })) as Leerling[] | null) ?? [];
  cache = { tijd: Date.now(), lijst };
  return lijst;
}

export async function leerling(id: string): Promise<Leerling | null> {
  return (await leerlingen()).find((l) => l.id === id) ?? null;
}

/** Focusvakken van een leerling, gekozen door een begeleider (null = nog niet gekozen). */
export interface Focus {
  vakken: string[];
  door: string;
  op: string;
}

export async function leesFocus(id: string): Promise<Focus | null> {
  return (await begeleidingStore().get(`focus/${id}`, { type: 'json' })) as Focus | null;
}

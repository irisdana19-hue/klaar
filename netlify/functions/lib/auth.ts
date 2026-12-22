// Ondertekende sessies (HMAC-SHA256), 90 dagen geldig.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { naamSleutel } from './naam-en-code.mjs';
import { leerling } from './stores';

export type Rol = 'leerling' | 'coach';

export interface Jeton {
  /** id van de leerling (bv. "L030") of van de coach ("C-…"). */
  sub: string;
  rol: Rol;
  /** Tokenversie: moet overeenkomen met de huidige versie van de leerling/coach. */
  tv: number;
  /** Vervaldatum (seconden sinds 1970). */
  exp: number;
}

export const GELDIGHEID_SEC = 90 * 24 * 3600;

function geheim(): string {
  const s = process.env.SESSION_SECRET ?? '';
  if (s.length < 32) throw new Error('SESSION_SECRET ontbreekt of is te kort (minstens 32 tekens).');
  return s;
}

const handtekening = (data: string, sleutel: string) => createHmac('sha256', sleutel).update(data).digest('base64url');

export function maakJeton(j: Omit<Jeton, 'exp'>, nu = Date.now(), sleutel = geheim()): string {
  const payload = Buffer.from(JSON.stringify({ ...j, exp: Math.floor(nu / 1000) + GELDIGHEID_SEC })).toString('base64url');
  return `${payload}.${handtekening(payload, sleutel)}`;
}

/** Controleert handtekening en vervaldatum. Geeft null bij een ongeldig jeton. */
export function leesJeton(tekst: string | null | undefined, nu = Date.now(), sleutel = geheim()): Jeton | null {
  if (!tekst || tekst.length > 2000) return null;
  const [payload, sig, ...rest] = tekst.split('.');
  if (!payload || !sig || rest.length) return null;
  const verwacht = Buffer.from(handtekening(payload, sleutel));
  const gekregen = Buffer.from(sig);
  if (verwacht.length !== gekregen.length || !timingSafeEqual(verwacht, gekregen)) return null;
  try {
    const j = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Jeton;
    if (typeof j.sub !== 'string' || (j.rol !== 'leerling' && j.rol !== 'coach') || typeof j.exp !== 'number') return null;
    if (j.exp * 1000 <= nu) return null;
    return j;
  } catch {
    return null;
  }
}

export function jetonUitVerzoek(req: Request): Jeton | null {
  const kop = req.headers.get('authorization') ?? '';
  const m = kop.match(/^Bearer\s+(.+)$/i);
  return leesJeton(m?.[1]);
}

// ---- Coaches (uit de omgevingsvariabele COACHES) ----

export interface Coach {
  voornaam: string;
  achternaam: string;
  codeHash: string;
  /** Optioneel: verhogen = alle sessies van deze coach beëindigen. */
  tv?: number;
  /**
   * Klassen die deze coach mag zien (zelfde tekst als "klas" bij de leerlingen, bv. "Zuid - Middel 3").
   * Ontbreekt dit veld, dan ziet de coach ALLE leerlingen (de coördinator).
   */
  groepen?: string[];
}

const groepSleutel = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('nl');

/** Mag deze coach deze leerling zien? Gecontroleerd op de server, voor elk verzoek. */
export function zietLeerling(coach: Pick<Coach, 'groepen'>, l: { klas?: string | null }): boolean {
  if (coach.groepen === undefined) return true;
  if (!Array.isArray(coach.groepen) || !l.klas) return false;
  const g = groepSleutel(l.klas);
  return coach.groepen.some((x) => groepSleutel(x) === g);
}

export function coaches(): Coach[] {
  try {
    const lijst = JSON.parse(process.env.COACHES || '[]');
    return Array.isArray(lijst) ? lijst : [];
  } catch {
    console.error('COACHES is geen geldige JSON-lijst.');
    return [];
  }
}

/** Stabiel id voor een coach, zonder de naam zelf te tonen. */
export function coachId(sleutel: string): string {
  return 'C-' + createHash('sha256').update(sleutel).digest('hex').slice(0, 10);
}

// ---- Toegang ----

export const geenToegang = () =>
  Response.json({ fout: 'niet-aangemeld' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
export const verboden = () => Response.json({ fout: 'geen-toegang' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });

/** Geldige sessie van een LEERLING (nog bestaand, juiste tokenversie). */
export async function vereisLeerling(req: Request) {
  const j = jetonUitVerzoek(req);
  if (!j || j.rol !== 'leerling') return null;
  const l = await leerling(j.sub);
  if (!l || (l.tokenVersie ?? 0) !== j.tv) return null;
  return { jeton: j, leerling: l };
}

/** Geldige sessie van een COACH. Een leerlingenjeton opent NOOIT de coach-API. */
export async function vereisCoach(req: Request) {
  const j = jetonUitVerzoek(req);
  if (!j || j.rol !== 'coach') return null;
  const c = coaches().find((x) => coachId(naamSleutel(x.voornaam) + '|' + naamSleutel(x.achternaam)) === j.sub);
  if (!c || (c.tv ?? 0) !== j.tv) return null;
  return { jeton: j, coach: c };
}

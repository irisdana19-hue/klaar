import { dagInBrussel, isDag, maandagVan, type Dag } from '../../../shared/datum';

export const GEEN_CACHE = { 'Cache-Control': 'no-store' };

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: GEEN_CACHE });

/** Maandag van de gevraagde week (?start=YYYY-MM-DD), anders van deze week. */
export function maandagUitVerzoek(req: Request, nu = new Date()): Dag | null {
  const start = new URL(req.url).searchParams.get('start');
  if (!start) return maandagVan(dagInBrussel(nu));
  return isDag(start) ? maandagVan(start) : null;
}

/**
 * "Nu". Alleen lokaal (netlify dev) kan KLAAR_TEST_NU een andere datum geven, om de opvolging te testen.
 * Online wordt die variabele genegeerd.
 */
export function nuVanServer(): Date {
  const t = process.env.NETLIFY_DEV === 'true' ? process.env.KLAAR_TEST_NU : undefined;
  return t && !Number.isNaN(Date.parse(t)) ? new Date(t) : new Date();
}

// POST /api/login  { voornaam, achternaam, code }  →  { jeton, rol, voornaam, initialen, koppeling? }
import type { Config } from '@netlify/functions';
import { coachId, coaches, maakJeton } from './lib/auth';
import { koppelingVan } from './lib/koppeling';
import { staatVan } from './lib/link.mjs';
import { controleerCode, isGeldigeCode, naamSleutel } from './lib/naam-en-code.mjs';
import { isGeblokkeerd, noteerMislukt, wisPogingen } from './lib/ratelimit';
import { leerlingen } from './lib/stores';

const GEEN_CACHE = { 'Cache-Control': 'no-store' };

// Zelfde antwoord of de naam of de code fout is.
const fout = () => Response.json({ fout: 'klopt-niet' }, { status: 401, headers: GEEN_CACHE });

const initialen = (v: string, a: string) =>
  ((v.trim()[0] ?? '') + (a.trim().split(/\s+/).pop()?.[0] ?? '')).toUpperCase();

export default async (req: Request) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });

  let body: { voornaam?: unknown; achternaam?: unknown; code?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ fout: 'ongeldig' }, { status: 400, headers: GEEN_CACHE });
  }
  const voornaam = typeof body.voornaam === 'string' ? body.voornaam.slice(0, 80) : '';
  const achternaam = typeof body.achternaam === 'string' ? body.achternaam.slice(0, 80) : '';
  const code = body.code;
  const v = naamSleutel(voornaam);
  const a = naamSleutel(achternaam);
  if (!v || !a || !isGeldigeCode(code)) return fout();

  const naam = `${v}|${a}`;
  if (await isGeblokkeerd(naam)) {
    return Response.json({ fout: 'te-veel-pogingen' }, { status: 429, headers: { ...GEEN_CACHE, 'Retry-After': '900' } });
  }

  // Leerlingen en coaches met die naam (meestal 0 of 1).
  const kandidaten: { rol: 'leerling' | 'coach'; id: string; tv: number; hash: string; voornaam: string; achternaam: string; icsUrl?: string }[] = [];
  for (const l of await leerlingen()) {
    if (l.naamSleutel === naam) kandidaten.push({ rol: 'leerling', id: l.id, tv: l.tokenVersie ?? 0, hash: l.codeHash, voornaam: l.voornaam, achternaam: l.achternaam, icsUrl: l.icsUrl });
  }
  for (const c of coaches()) {
    if (`${naamSleutel(c.voornaam)}|${naamSleutel(c.achternaam)}` === naam) {
      kandidaten.push({ rol: 'coach', id: coachId(naam), tv: c.tv ?? 0, hash: c.codeHash, voornaam: c.voornaam, achternaam: c.achternaam });
    }
  }

  let gevonden: (typeof kandidaten)[number] | null = null;
  if (!kandidaten.length) {
    await controleerCode(code, null); // even lang rekenen als bij een bestaande naam
  } else {
    for (const k of kandidaten) {
      if (await controleerCode(code, k.hash)) {
        gevonden = k;
        break;
      }
    }
  }

  if (!gevonden) {
    await noteerMislukt(naam);
    return fout();
  }

  await wisPogingen(naam);
  const jeton = maakJeton({ sub: gevonden.id, rol: gevonden.rol, tv: gevonden.tv });
  // Leerling zonder agenda-link: de app gaat meteen naar "Koppel je Smartschool-agenda".
  const koppeling = gevonden.rol === 'leerling' ? staatVan(await koppelingVan({ id: gevonden.id, icsUrl: gevonden.icsUrl })) : undefined;
  return Response.json(
    { jeton, rol: gevonden.rol, voornaam: gevonden.voornaam, initialen: initialen(gevonden.voornaam, gevonden.achternaam), koppeling },
    { headers: GEEN_CACHE }
  );
};

export const config: Config = { path: '/api/login' };

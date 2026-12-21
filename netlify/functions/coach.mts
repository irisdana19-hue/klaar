// GET /api/coach?start=YYYY-MM-DD[&formaat=csv]   (ALLEEN met een coach-jeton)
import type { Config } from '@netlify/functions';
import { DAGNAMEN_KORT, dagInBrussel, dagNummer, isoWeek, plusDagen, weekLabel } from '../../shared/datum';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach } from './lib/auth';
import { GEEN_CACHE, json, maandagUitVerzoek } from './lib/http';
import { leerlingen } from './lib/stores';
import { aandachtVolgorde, coachCijfers, leesStatus, takenVanWeek } from './lib/week';

const GELIJKTIJDIG = 6;
/** Na deze tijd lezen we Smartschool niet meer opnieuw (de functie heeft ± 10 s). */
const BUDGET_MS = 4000;

export default async (req: Request) => {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const sessie = await vereisCoach(req);
  if (!sessie) return jetonUitVerzoek(req)?.rol === 'leerling' ? verboden() : geenToegang();

  const nu = new Date();
  const start = Date.now();
  const maandag = maandagUitVerzoek(req, nu);
  if (!maandag) return json({ fout: 'ongeldige-week' }, 400);
  const vandaag = dagInBrussel(nu);

  const lijst = await leerlingen();
  const rijen: any[] = new Array(lijst.length);
  let volgende = 0;
  const werker = async () => {
    while (volgende < lijst.length) {
      const i = volgende++;
      const l = lijst[i];
      const naam = `${l.voornaam} ${l.achternaam}`;
      const initialen = (l.voornaam[0] + (l.achternaam.split(/\s+/).pop()?.[0] ?? '')).toUpperCase();
      try {
        const week = await takenVanWeek(l, maandag, { nu, alleenCache: Date.now() - start > BUDGET_MS });
        const status = await leesStatus(l.id, maandag);
        const c = coachCijfers(week.taken, status.taken, maandag, vandaag);
        rijen[i] = { id: l.id, naam, initialen, groep: l.groep ?? null, ...c, bron: week.bron, opgehaald: week.opgehaald };
      } catch {
        rijen[i] = { id: l.id, naam, initialen, groep: l.groep ?? null, dagen: [], totaal: { gepland: 0, klaar: 0, teLaat: 0, hulp: 0 }, bron: 'geen', opgehaald: null, fout: true };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(GELIJKTIJDIG, lijst.length) }, werker));
  rijen.sort(aandachtVolgorde);

  const som = (k: 'gepland' | 'klaar' | 'teLaat' | 'hulp') => rijen.reduce((s, r) => s + r.totaal[k], 0);
  const opgehaald = rijen.map((r) => r.opgehaald).filter(Boolean).sort()[0] ?? null;

  if (new URL(req.url).searchParams.get('formaat') === 'csv') {
    const cel = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const dagKop = Array.from({ length: 7 }, (_, i) => {
      const d = plusDagen(maandag, i);
      return `${DAGNAMEN_KORT[i]} ${dagNummer(d)} (klaar/gepland)`;
    });
    const regels = [
      ['Leerling', 'Groep', ...dagKop, 'Klaar', 'Gepland', 'Te laat', 'Hulp'].map(cel).join(';'),
      ...rijen.map((r) =>
        [r.naam, r.groep ?? '', ...Array.from({ length: 7 }, (_, i) => (r.dagen[i] ? `${r.dagen[i].klaar}/${r.dagen[i].gepland}` : '')), r.totaal.klaar, r.totaal.gepland, r.totaal.teLaat, r.totaal.hulp]
          .map(cel)
          .join(';')
      ),
    ];
    return new Response('\uFEFF' + regels.join('\r\n') + '\r\n', {
      headers: {
        ...GEEN_CACHE,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="overzicht-${isoWeek(maandag)}.csv"`,
      },
    });
  }

  return json({
    week: { start: maandag, eind: plusDagen(maandag, 6), iso: isoWeek(maandag), label: weekLabel(maandag), vandaag },
    coach: { voornaam: sessie.coach.voornaam },
    opgehaald,
    kerncijfers: { leerlingen: rijen.length, gepland: som('gepland'), klaar: som('klaar'), teLaat: som('teLaat'), hulp: som('hulp') },
    rijen,
  });
};

export const config: Config = { path: '/api/coach' };

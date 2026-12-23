// GET /api/coach?start=YYYY-MM-DD[&formaat=csv]   (ALLEEN met een coach-jeton)
import type { Config } from '@netlify/functions';
import { DAGNAMEN_KORT, dagInBrussel, dagNummer, isoWeek, plusDagen, weekLabel } from '../../shared/datum';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import { cijfersVan, kleurVan, opvolgingStart } from './lib/fiche';
import { GEEN_CACHE, json, maandagUitVerzoek, nuVanServer } from './lib/http';
import { koppelingVan } from './lib/koppeling';
import { leesFiche, staatVan } from './lib/link.mjs';
import { laagPunt, leesPunten } from './lib/punten';
import { koppelStore, leerlingen, leesFocus } from './lib/stores';
import { aandachtVolgorde, coachCijfers, leesStatus, takenVanWeek } from './lib/week';

const GELIJKTIJDIG = 6;
const KOPPEL_TEKST = { gekoppeld: 'Gekoppeld', ontbreekt: 'Link ontbreekt', 'werkt-niet': 'Link werkt niet meer' };
/** Na deze tijd lezen we Smartschool niet meer opnieuw (de functie heeft ± 10 s). */
const BUDGET_MS = 4000;

export default async (req: Request) => {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const sessie = await vereisCoach(req);
  if (!sessie) return jetonUitVerzoek(req)?.rol === 'leerling' ? verboden() : geenToegang();

  const nu = nuVanServer();
  const start = Date.now();
  const maandag = maandagUitVerzoek(req, nu);
  if (!maandag) return json({ fout: 'ongeldige-week' }, 400);
  const vandaag = dagInBrussel(nu);

  // Alleen de leerlingen van de groepen van deze coach (de coördinator ziet iedereen).
  const lijst = (await leerlingen()).filter((l) => zietLeerling(sessie.coach, l));
  const rijen: any[] = new Array(lijst.length);
  let volgende = 0;
  const werker = async () => {
    while (volgende < lijst.length) {
      const i = volgende++;
      const l = lijst[i];
      const naam = `${l.voornaam} ${l.achternaam}`;
      const initialen = (l.voornaam[0] + (l.achternaam.split(/\s+/).pop()?.[0] ?? '')).toUpperCase();
      const [focus, punten] = await Promise.all([leesFocus(l.id).catch(() => null), leesPunten(l.id).catch(() => null)]);
      const basis = { id: l.id, naam, initialen, groep: l.groep ?? null, klas: l.klas ?? null, focus: (focus?.vakken ?? []).map((vak) => ({ vak, kleur: 'grijs' })), laagPunt: laagPunt(punten, vandaag) };
      const leeg = { dagen: [], totaal: { gepland: 0, klaar: 0, teLaat: 0, hulp: 0 }, bron: 'geen', opgehaald: null };
      let k: Awaited<ReturnType<typeof koppelingVan>> = null;
      try {
        k = await koppelingVan(l);
        if (!k) {
          rijen[i] = { ...basis, ...leeg, koppeling: 'ontbreekt' };
          continue;
        }
        const week = await takenVanWeek(l, k, maandag, { nu, alleenCache: Date.now() - start > BUDGET_MS });
        const status = await leesStatus(l.id, maandag);
        const c = coachCijfers(week.taken, status.taken, maandag, vandaag);
        const koppeling = staatVan(await leesFiche(koppelStore(), l.id));
        // Per focusvak: volgt de leerling het schema in deze week? (groen / oranje / rood / grijs)
        const startOpv = opvolgingStart(vandaag);
        const focusKleur = basis.focus.map(({ vak }) => {
          const f = cijfersVan(week.taken.filter((t) => t.vak === vak && t.dag >= startOpv), status.taken, vandaag);
          return { vak, kleur: kleurVan(f.volgensPlanning, f.gepland), hulp: f.hulp };
        });
        rijen[i] = { ...basis, ...c, focus: focusKleur, bron: week.bron, opgehaald: week.opgehaald, koppeling };
      } catch {
        const koppeling = k ? staatVan(await leesFiche(koppelStore(), l.id).catch(() => k)) : 'ontbreekt';
        rijen[i] = { ...basis, ...leeg, koppeling, fout: true };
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
      ['Leerling', 'Groep', ...dagKop, 'Klaar', 'Gepland', 'Te laat', 'Hulp', 'Agenda'].map(cel).join(';'),
      ...rijen.map((r) =>
        [r.naam, r.groep ?? '', ...Array.from({ length: 7 }, (_, i) => (r.dagen[i] ? `${r.dagen[i].klaar}/${r.dagen[i].gepland}` : '')), r.totaal.klaar, r.totaal.gepland, r.totaal.teLaat, r.totaal.hulp, KOPPEL_TEKST[r.koppeling as keyof typeof KOPPEL_TEKST]]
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
    coach: { voornaam: sessie.coach.voornaam, groepen: sessie.coach.groepen ?? null },
    opgehaald,
    kerncijfers: {
      leerlingen: rijen.length, gepland: som('gepland'), klaar: som('klaar'), teLaat: som('teLaat'), hulp: som('hulp'),
      zonderLink: rijen.filter((r) => r.koppeling !== 'gekoppeld').length,
    },
    rijen,
  });
};

export const config: Config = { path: '/api/coach' };

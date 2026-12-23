// GET /api/week?start=YYYY-MM-DD  (jeton van een leerling)
// Geeft enkel wat het scherm toont: geen leerkrachten, geen klassen, geen links.
import type { Config } from '@netlify/functions';
import type { Agenda } from './lib/ics-parser';
import { leesPunten, openToetsen, voorbijeToetsen } from './lib/punten';
import { dagInBrussel, isoWeek, maandagVan, plusDagen, weekLabel, type Dag } from '../../shared/datum';
import { geenToegang, vereisLeerling } from './lib/auth';
import { json, maandagUitVerzoek } from './lib/http';
import { koppelingVan } from './lib/koppeling';
import { leesFiche, staatVan } from './lib/link.mjs';
import { GeenAgenda } from './lib/smartschool';
import { koppelStore } from './lib/stores';
import { tijden } from './lib/tijden';
import { bijlesInfo, dagOverzicht, eersteBijlesNa, isToetsItem, leesStatus, takenVanWeek, vakantieInWeek } from './lib/week';

async function puntenOpen(id: string, agenda: Agenda | null, vandaag: Dag): Promise<number> {
  if (!agenda) return 0;
  const doc = await leesPunten(id);
  return openToetsen(voorbijeToetsen(agenda.opdrachten, agenda.evaluaties, vandaag, plusDagen(vandaag, -21)), doc, vandaag, 21).length;
}

export default async (req: Request) => {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const sessie = await vereisLeerling(req);
  if (!sessie) return geenToegang();
  const l = sessie.leerling;

  const nu = new Date();
  const maandag = maandagUitVerzoek(req, nu);
  if (!maandag) return json({ fout: 'ongeldige-week' }, 400);

  // Nog geen (of een gewiste) agenda-link: de app toont "Koppel je Smartschool-agenda".
  const k = await koppelingVan(l);
  if (!k) return json({ fout: 'geen-koppeling' }, 409);

  let week;
  try {
    week = await takenVanWeek(l, k, maandag, { nu });
  } catch (e) {
    if (e instanceof GeenAgenda) return json({ fout: 'smartschool-onbereikbaar' }, 503);
    throw e;
  }

  // Statussen van deze week + van de weken waar verwante momenten staan (voor "Jouw plan").
  const ids = new Set([...week.taken, ...week.buiten].map((t) => t.id));
  const andereWeken = [...new Set(week.buiten.map((t) => maandagVan(t.dag)))].filter((m) => m !== maandag).slice(0, 4);
  const docs = await Promise.all([maandag, ...andereWeken].map((m) => leesStatus(l.id, m)));
  const status = { taken: Object.assign({}, ...docs.reverse().map((d) => d.taken)) as Record<string, unknown> };
  const agenda = week.agenda;
  const vakantie = agenda ? vakantieInWeek(agenda.vakanties, maandag) : null;
  const zondag = plusDagen(maandag, 6);
  const toetsen = week.taken.filter(isToetsItem).length;
  const terug = agenda && vakantie ? eersteBijlesNa(agenda.bijlessen, vakantie.tot) : null;
  const examen = agenda?.evaluaties.find((p) => p.van <= zondag && p.tot >= maandag) ?? null;

  return json({
    week: { start: maandag, eind: zondag, iso: isoWeek(maandag), label: weekLabel(maandag), vandaag: dagInBrussel(nu) },
    leerling: { voornaam: l.voornaam, initialen: (l.voornaam[0] + (l.achternaam.split(/\s+/).pop()?.[0] ?? '')).toUpperCase(), groep: l.groep ?? null },
    bron: { status: week.bron, opgehaald: week.opgehaald },
    koppeling: staatVan(await leesFiche(koppelStore(), l.id)),
    dagen: dagOverzicht(week.taken, maandag),
    taken: week.taken,
    buiten: week.buiten,
    status: Object.fromEntries(Object.entries(status.taken).filter(([id]) => ids.has(id))),
    volgendeBijles: bijlesInfo(agenda, nu),
    vakantie: vakantie && {
      titel: vakantie.titel, van: vakantie.van, tot: vakantie.tot, heleWeek: vakantie.heleWeek,
      terugNaarBijles: terug ? { datum: terug.datum, tijd: terug.tijd ?? null } : null,
    },
    examenperiode: examen,
    druk: toetsen >= tijden.drukkeWeekVanaf ? { toetsen } : null,
    // Toetsen van de laatste 3 weken zonder punt: de app vraagt ernaar.
    puntenOpen: await puntenOpen(l.id, agenda, dagInBrussel(nu)).catch(() => 0),
  });
};

export const config: Config = { path: '/api/week' };

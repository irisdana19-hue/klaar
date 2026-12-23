// GET /api/coach/vakken   (ALLEEN met een coach-jeton)
// "Per vak": wat komt eraan in de komende 3 weken, per vak, met de leerlingen van de klas(sen) van deze coach.
import type { Config } from '@netlify/functions';
import { dagInBrussel, maandagVan, plusDagen, type Dag } from '../../shared/datum';
import type { TaakStatus } from '../../shared/types';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import { BINNENKORT_DAGEN, itemVan, stelFocusVoor } from './lib/fiche';
import { json, nuVanServer } from './lib/http';
import { koppelingVan } from './lib/koppeling';
import { groepeerPerVak, type PerVakInvoer } from './lib/pervak';
import { echtType, plan } from './lib/planner';
import { agendaVan } from './lib/smartschool';
import { leerlingen, leesFocus } from './lib/stores';
import { tijden } from './lib/tijden';
import { leesStatus, splitsWeek } from './lib/week';

const GELIJKTIJDIG = 6;
/** Na deze tijd lezen we Smartschool niet meer opnieuw, alleen nog de bewaarde kopie. */
const BUDGET_MS = 4000;

export default async (req: Request) => {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const sessie = await vereisCoach(req);
  if (!sessie) return jetonUitVerzoek(req)?.rol === 'leerling' ? verboden() : geenToegang();

  const nu = nuVanServer();
  const begin = Date.now();
  const vandaag = dagInBrussel(nu);
  const tot = plusDagen(vandaag, BINNENKORT_DAGEN);
  const maandagen: Dag[] = [];
  for (let m = maandagVan(vandaag); m <= tot; m = plusDagen(m, 7)) maandagen.push(m);

  const lijst = (await leerlingen()).filter((l) => zietLeerling(sessie.coach, l));
  const invoer: PerVakInvoer[] = [];
  let zonderAgenda = 0;
  let volgende = 0;
  const werker = async () => {
    while (volgende < lijst.length) {
      const l = lijst[volgende++];
      try {
        const k = await koppelingVan(l);
        const agenda = await agendaVan(l, k, { nu, alleenCache: Date.now() - begin > BUDGET_MS }).catch(() => null);
        if (!agenda) {
          zonderAgenda++;
          continue;
        }
        const { opdrachten, evaluaties } = agenda.item.agenda;
        const komend = opdrachten.filter((o) => o.datum >= vandaag && o.datum <= tot && o.type !== 'meebrengen');
        if (!komend.length) continue;
        const gepland = plan(opdrachten, { tijden, evaluaties, eersteGezien: agenda.item.gezien });
        const kaarten = maandagen.flatMap((m) => splitsWeek(gepland, m).taken);
        const statussen = await Promise.all(maandagen.map((m) => leesStatus(l.id, m)));
        const status: Record<string, TaakStatus> = Object.assign({}, ...statussen.map((s) => s.taken));
        const focus = (await leesFocus(l.id))?.vakken ?? stelFocusVoor(opdrachten, kaarten, status, vandaag);
        invoer.push({
          id: l.id,
          naam: `${l.voornaam} ${l.achternaam}`,
          focus,
          items: komend.map((o) => ({ ...itemVan(o, kaarten, status, vandaag, echtType(o, evaluaties)), vak: o.vak })),
        });
      } catch (e) {
        console.warn(`Per vak: ${l.id} overgeslagen: ${(e as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(GELIJKTIJDIG, lijst.length) }, werker));

  return json({
    vandaag,
    tot,
    coach: { voornaam: sessie.coach.voornaam, groepen: sessie.coach.groepen ?? null },
    leerlingen: lijst.length,
    zonderAgenda,
    groepen: groepeerPerVak(invoer),
  });
};

export const config: Config = { path: '/api/coach/vakken' };

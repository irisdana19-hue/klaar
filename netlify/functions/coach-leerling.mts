// GET /api/coach/leerling?id=L011   (ALLEEN met een coach-jeton)
// De fiche van één leerling: focusvakken, opvolging per vak, opdrachten per vak, samenvatting semester 1.
// Een coach ziet alleen de leerlingen van haar klas(sen).
import type { Config } from '@netlify/functions';
import { dagInBrussel, isoWeek, maandagVan, plusDagen, type Dag } from '../../shared/datum';
import type { Taak, TaakStatus } from '../../shared/types';
import { leesArchief, samenvoegen } from './lib/archief';
import { geenToegang, jetonUitVerzoek, verboden, vereisCoach, zietLeerling } from './lib/auth';
import {
  BINNENKORT_DAGEN, itemVan, opvolgingPerVak, opvolgingStart, schooljaarStart, semesterSamenvatting, stelFocusVoor,
  type FicheItem,
} from './lib/fiche';
import { json, nuVanServer } from './lib/http';
import { leesNotities, leesPunten, perVak as puntenPerVak, PERIODES, voorbijeToetsen } from './lib/punten';
import { koppelingVan } from './lib/koppeling';
import { leesFiche, staatVan } from './lib/link.mjs';
import { echtType, plan } from './lib/planner';
import { agendaVan, type AgendaResultaat } from './lib/smartschool';
import { koppelStore, leerling, leesFocus, snapshotStore } from './lib/stores';
import { tijden } from './lib/tijden';
import { bijlesInfo, leesStatus, splitsWeek } from './lib/week';

export default async (req: Request) => {
  if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  const sessie = await vereisCoach(req);
  if (!sessie) return jetonUitVerzoek(req)?.rol === 'leerling' ? verboden() : geenToegang();

  const id = new URL(req.url).searchParams.get('id') ?? '';
  const l = /^[A-Za-z0-9_-]{1,40}$/.test(id) ? await leerling(id) : null;
  if (!l || !zietLeerling(sessie.coach, l)) return json({ fout: 'onbekend' }, 404);

  const nu = nuVanServer();
  const vandaag = dagInBrussel(nu);
  const k = await koppelingVan(l);
  let agenda: AgendaResultaat | null = null;
  try {
    agenda = await agendaVan(l, k, { nu });
  } catch {
    // Geen agenda (nog niet gekoppeld, of Smartschool onbereikbaar zonder kopie): het archief kan nog iets tonen.
  }
  const [archief, focus, punten, notities] = await Promise.all([leesArchief(l.id), leesFocus(l.id), leesPunten(l.id), leesNotities(l.id)]);
  const evaluaties = agenda?.item.agenda.evaluaties ?? [];
  const opdrachten = samenvoegen(archief, agenda?.item.agenda.opdrachten ?? []).filter((o) => o.datum >= schooljaarStart(vandaag));
  const gepland = plan(opdrachten, { tijden, evaluaties, eersteGezien: agenda?.item.gezien });

  // Weken met kaarten: van de start van de opvolging (of deze week) tot na "Binnenkort".
  const huidige = maandagVan(vandaag);
  const startOpv = opvolgingStart(vandaag);
  const eerste = maandagVan(startOpv) < huidige ? maandagVan(startOpv) : huidige;
  const laatste = maandagVan(plusDagen(vandaag, BINNENKORT_DAGEN));
  const maandagen: Dag[] = [];
  for (let m = eerste; m <= laatste; m = plusDagen(m, 7)) maandagen.push(m);

  const perWeek = await Promise.all(
    maandagen.map(async (m) => {
      const [snap, st] = await Promise.all([
        m < huidige ? (snapshotStore().get(`${l.id}/${isoWeek(m)}`, { type: 'json' }) as Promise<{ taken: Taak[] } | null>) : null,
        leesStatus(l.id, m),
      ]);
      // Voorbije week: de kaarten zoals de leerling ze zag (bevroren kopie), anders opnieuw berekend.
      return { kaarten: snap?.taken ?? splitsWeek(gepland, m).taken, status: st.taken };
    })
  );
  const kaarten = perWeek.flatMap((w) => w.kaarten);
  const status: Record<string, TaakStatus> = Object.assign({}, ...perWeek.map((w) => w.status));

  // Opdrachten per vak: binnenkort en gehad (sinds de start van de opvolging).
  const tot = plusDagen(vandaag, BINNENKORT_DAGEN);
  const perVak = new Map<string, { binnenkort: FicheItem[]; gehad: FicheItem[] }>();
  for (const o of opdrachten) {
    const binnenkort = o.datum >= vandaag && o.datum <= tot;
    const gehad = o.datum >= startOpv && o.datum < vandaag;
    if (!binnenkort && !gehad) continue;
    const v = perVak.get(o.vak) ?? { binnenkort: [], gehad: [] };
    const item = itemVan(o, kaarten, status, vandaag, echtType(o, evaluaties));
    (binnenkort ? v.binnenkort : v.gehad).push(item);
    perVak.set(o.vak, v);
  }
  for (const v of perVak.values()) v.gehad.reverse(); // nieuwste eerst

  // Alle vakken van dit schooljaar (meest voorkomend eerst).
  const telling = new Map<string, number>();
  for (const o of opdrachten) if (o.vak) telling.set(o.vak, (telling.get(o.vak) ?? 0) + 1);
  const vakken = [...telling.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nl')).map(([v]) => v);

  const gekozen = focus?.vakken ?? null;
  const focusVakken = gekozen ?? stelFocusVoor(opdrachten, kaarten, status, vandaag);
  const alleVakken = [...new Set([...focusVakken, ...vakken, ...perVak.keys()])];

  return json({
    vandaag,
    opvolgingStart: startOpv,
    leerling: {
      id: l.id,
      voornaam: l.voornaam,
      naam: `${l.voornaam} ${l.achternaam}`,
      klas: l.klas ?? null,
      groep: l.groep ?? null,
      koppeling: staatVan(await leesFiche(koppelStore(), l.id)),
      bijles: bijlesInfo(agenda?.item.agenda ?? null, nu),
      opgehaald: agenda?.item.opgehaald ?? null,
    },
    focus: { vakken: focusVakken, gekozen: !!gekozen, door: focus?.door ?? null, op: focus?.op ?? null },
    vakken: alleVakken,
    opvolging: opvolgingPerVak(kaarten, status, vandaag, alleVakken),
    perVak: Object.fromEntries(perVak),
    semester1: semesterSamenvatting(opdrachten, vandaag, (o) => echtType(o, evaluaties)),
    punten: {
      // Voorbije toetsen en taken van dit schooljaar, met hun punt (als dat er is).
      toetsen: (() => {
        const lijst = voorbijeToetsen(opdrachten, evaluaties, vandaag, schooljaarStart(vandaag)).map((t) => ({ ...t, punt: punten.toetsen[t.uid] ?? null }));
        const gekend = new Set(lijst.map((t) => t.uid));
        // Punten van opdrachten die niet meer in de agenda staan, blijven zichtbaar.
        for (const [uid, p] of Object.entries(punten.toetsen)) {
          if (!gekend.has(uid)) lijst.push({ uid, vak: p.vak, titel: p.titel, datum: p.datum, type: p.type, punt: p });
        }
        return lijst.sort((a, b) => b.datum.localeCompare(a.datum));
      })(),
      perVak: puntenPerVak(punten),
      rapport: Object.values(punten.rapport).sort((a, b) => a.vak.localeCompare(b.vak, 'nl') || PERIODES.indexOf(a.periode) - PERIODES.indexOf(b.periode)),
    },
    notities: [...notities].reverse().map((n) => ({ id: n.id, tekst: n.tekst, wie: n.wie, op: n.op, eigen: n.door === sessie.jeton.sub })),
  });
};

export const config: Config = { path: '/api/coach/leerling' };

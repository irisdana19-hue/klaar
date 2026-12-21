// Zet opdrachten om in taken en studeermomenten, met de tijdsgrille uit config/tijden.json.
// Zuivere functie: zelfde invoer → zelfde plan (dus stabiele id's).
import { plusDagen, type Dag } from '../../../shared/datum';
import type { Periode, Taak, TypeSleutel } from '../../../shared/types';
import type { Opdracht } from './ics-parser';

export interface TypeRegel {
  label: string;
  minuten: number;
  sessies: number;
  venster: number;
  modus: 'toets' | 'werk';
  groot?: boolean;
}

export interface Tijden {
  plafondPerDag: number;
  afrondenOp: number;
  maxDagenVooruit: number;
  /** Vanaf zoveel toetsen in een week: "Drukke week". */
  drukkeWeekVanaf: number;
  types: Record<TypeSleutel, TypeRegel>;
  typeAliassen: Record<string, string>;
  coefficienten: Record<string, number>;
  stappen: Record<string, string[]>;
}

export interface PlanOpties {
  tijden: Tijden;
  evaluaties?: Periode[];
  /** Dag waarop elke opdracht (UID) voor het eerst gezien werd: nooit momenten vóór die dag. */
  eersteGezien?: Record<string, Dag>;
}

/** Kleine en grote toetsen tijdens een examenperiode worden examens. */
export function echtType(o: Opdracht, evaluaties: Periode[] = []): TypeSleutel {
  if ((o.type === 'kleineToets' || o.type === 'groteToets') && evaluaties.some((p) => o.datum >= p.van && o.datum <= p.tot)) {
    return 'examen';
  }
  return o.type;
}

/** Totaal (afgerond) verdeeld over n delen, elk een veelvoud van `stap`, minstens `stap`. */
export function verdeel(totaal: number, n: number, stap: number): number[] {
  const eenheden = Math.max(n, Math.round(totaal / stap));
  const basis = Math.floor(eenheden / n);
  const extra = eenheden % n;
  return Array.from({ length: n }, (_, i) => (basis + (i < extra ? 1 : 0)) * stap);
}

export function totaleMinuten(type: TypeSleutel, vak: string, t: Tijden): number {
  const regel = t.types[type];
  const coef = t.coefficienten[vak] ?? 1;
  return Math.max(t.afrondenOp, Math.round((regel.minuten * coef) / t.afrondenOp) * t.afrondenOp);
}

interface Moment {
  ouder: Opdracht;
  type: TypeSleutel;
  regel: TypeRegel;
  minuten: number;
  dag: Dag;
  /** Vroegste dag waarop dit moment mag (bij verschuiven door het plafond). */
  vroegst: Dag;
}

const maxDag = (a: Dag, b: Dag) => (a > b ? a : b);

function dagenTussen(van: Dag, tot: Dag): Dag[] {
  const uit: Dag[] = [];
  for (let d = van; d <= tot; d = plusDagen(d, 1)) uit.push(d);
  return uit;
}

export function plan(opdrachten: Opdracht[], opties: PlanOpties): Taak[] {
  const t = opties.tijden;
  const gezien = opties.eersteGezien ?? {};
  const taken: Taak[] = [];
  const momenten: Moment[] = [];

  for (const o of opdrachten) {
    const type = echtType(o, opties.evaluaties);
    const regel = t.types[type];
    const groot = !!regel.groot;
    const start = gezien[o.uid];

    // De toets zelf staat op de dag van de toets ("Op school").
    if (regel.modus === 'toets') {
      taken.push({
        id: o.uid, soort: type, vak: o.vak, titel: o.titel, beschrijving: o.beschrijving,
        dag: o.datum, deadline: o.datum, minuten: 0, groot, bron: 'ics',
      });
    }

    // Beschikbare dagen: venster vóór de deadline, nooit vóór de dag dat we de opdracht zagen.
    let eerste = plusDagen(o.datum, -regel.venster);
    const laatste = plusDagen(o.datum, -1);
    if (start) eerste = maxDag(eerste, start);
    let dagen = eerste <= laatste ? dagenTussen(eerste, laatste) : [];

    if (!dagen.length) {
      if (regel.modus === 'toets') continue; // te laat om nog te plannen: alleen de toets tonen
      dagen = [start && start <= o.datum ? maxDag(start, o.datum) : o.datum]; // werk: dan maar op de dag zelf
    }

    const n = Math.min(regel.sessies, dagen.length);
    const delen = verdeel(totaleMinuten(type, o.vak, t), n, t.afrondenOp);
    const vroegst = maxDag(plusDagen(o.datum, -t.maxDagenVooruit), start ?? '0000-01-01');
    for (let i = 0; i < n; i++) {
      // Spreid de momenten over het venster; het laatste moment valt op de dag ervoor.
      const idx = n === 1 ? dagen.length - 1 : Math.round((i * (dagen.length - 1)) / (n - 1));
      momenten.push({ ouder: o, type, regel, minuten: delen[i], dag: dagen[idx], vroegst });
    }
  }

  pasPlafondToe(momenten, t.plafondPerDag);

  // Nummer de momenten per opdracht in volgorde van datum (1/4, 2/4, ...).
  const perOuder = new Map<string, Moment[]>();
  for (const m of momenten) {
    const lijst = perOuder.get(m.ouder.uid) ?? [];
    lijst.push(m);
    perOuder.set(m.ouder.uid, lijst);
  }
  for (const lijst of perOuder.values()) {
    lijst.sort((a, b) => a.dag.localeCompare(b.dag));
    const van = lijst.length;
    lijst.forEach((m, i) => {
      const o = m.ouder;
      const deel = i + 1;
      if (m.regel.modus === 'toets') {
        taken.push({
          id: `${o.uid}#${deel}`, soort: 'studeren', vak: o.vak, titel: o.titel, beschrijving: o.beschrijving,
          dag: m.dag, deadline: o.datum, minuten: m.minuten, bron: 'ics',
          voor: { id: o.uid, soort: m.type, titel: o.titel, deel, van, tip: t.stappen[String(van)]?.[i] },
        });
      } else {
        taken.push({
          id: van === 1 ? o.uid : `${o.uid}#${deel}`, soort: m.type, vak: o.vak, titel: o.titel,
          beschrijving: o.beschrijving, dag: m.dag, deadline: o.datum, minuten: m.minuten, bron: 'ics',
          ...(van > 1 ? { deel, van } : {}),
        });
      }
    });
  }

  return taken.sort(
    (a, b) => a.dag.localeCompare(b.dag) || a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id)
  );
}

/**
 * Plafond per dag: is een dag te vol, dan schuiven we momenten naar de laatste vrije dag ervoor
 * (niet vóór `vroegst`, en niet op een dag met al een moment van dezelfde opdracht).
 * Lukt het niet, dan blijft de dag te vol.
 */
export function pasPlafondToe(momenten: Moment[], plafond: number): void {
  const last = (d: Dag) => momenten.filter((m) => m.dag === d).reduce((s, m) => s + m.minuten, 0);
  const dagen = [...new Set(momenten.map((m) => m.dag))].sort().reverse(); // laatste dag eerst

  for (const dag of dagen) {
    let veranderd = true;
    while (last(dag) > plafond && veranderd) {
      veranderd = false;
      // Eerst de momenten die het verst vooruit mogen (meeste speling).
      const kandidaten = momenten.filter((m) => m.dag === dag).sort((a, b) => a.vroegst.localeCompare(b.vroegst) || b.minuten - a.minuten);
      for (const m of kandidaten) {
        for (let d = plusDagen(dag, -1); d >= m.vroegst; d = plusDagen(d, -1)) {
          const broer = momenten.some((x) => x !== m && x.ouder.uid === m.ouder.uid && x.dag === d);
          if (!broer && last(d) + m.minuten <= plafond) {
            m.dag = d;
            veranderd = true;
            break;
          }
        }
        if (veranderd) break;
      }
    }
  }
}

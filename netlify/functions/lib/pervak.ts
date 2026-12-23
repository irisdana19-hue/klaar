// "Per vak": wat komt eraan in de klas, en voor welke leerlingen. Zuiver (getest).
import type { Dag } from '../../../shared/datum';
import type { Status, TypeSleutel } from '../../../shared/types';
import type { FicheItem } from './fiche';

export interface LeerlingItem extends FicheItem {
  vak: string;
}

export interface PerVakInvoer {
  id: string;
  naam: string;
  focus: string[];
  items: LeerlingItem[];
}

export interface PerVakLeerling {
  id: string;
  naam: string;
  /** Is dit vak een focusvak van deze leerling? */
  focus: boolean;
  status: Status | null;
  hulp: boolean;
  momenten: { klaar: number; totaal: number } | null;
}

export interface PerVakOpdracht {
  datum: Dag;
  type: TypeSleutel;
  titel: string;
  beschrijving: string;
  leerlingen: PerVakLeerling[];
}

export interface PerVakGroep {
  vak: string;
  /** Aantal leerlingen voor wie dit een focusvak is (en die iets hebben in deze periode). */
  focusLeerlingen: number;
  opdrachten: PerVakOpdracht[];
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Zelfde opdracht bij verschillende leerlingen (zelfde vak, dag, soort en titel) = één regel. */
export function groepeerPerVak(invoer: PerVakInvoer[]): PerVakGroep[] {
  const vakken = new Map<string, Map<string, PerVakOpdracht>>();
  const focusPerVak = new Map<string, Set<string>>();
  for (const l of invoer) {
    for (const i of l.items) {
      const vak = i.vak || 'Ander vak';
      const opdrachten = vakken.get(vak) ?? new Map<string, PerVakOpdracht>();
      vakken.set(vak, opdrachten);
      const sleutel = `${i.datum}|${i.type}|${norm(i.titel)}`;
      const o = opdrachten.get(sleutel) ?? { datum: i.datum, type: i.type, titel: i.titel, beschrijving: '', leerlingen: [] };
      if (!o.beschrijving && i.beschrijving) o.beschrijving = i.beschrijving;
      const focus = l.focus.includes(vak);
      if (!o.leerlingen.some((x) => x.id === l.id)) {
        o.leerlingen.push({ id: l.id, naam: l.naam, focus, status: i.status, hulp: i.hulp, momenten: i.momenten });
      }
      opdrachten.set(sleutel, o);
      if (focus) {
        const s = focusPerVak.get(vak) ?? new Set<string>();
        s.add(l.id);
        focusPerVak.set(vak, s);
      }
    }
  }
  const groepen: PerVakGroep[] = [];
  for (const [vak, opdrachten] of vakken) {
    const lijst = [...opdrachten.values()].sort((a, b) => a.datum.localeCompare(b.datum) || a.titel.localeCompare(b.titel, 'nl'));
    // Hulpvragen eerst, daarna alfabetisch.
    for (const o of lijst) o.leerlingen.sort((a, b) => Number(b.hulp) - Number(a.hulp) || a.naam.localeCompare(b.naam, 'nl'));
    groepen.push({ vak, focusLeerlingen: focusPerVak.get(vak)?.size ?? 0, opdrachten: lijst });
  }
  return groepen.sort(
    (a, b) =>
      b.focusLeerlingen - a.focusLeerlingen ||
      b.opdrachten.reduce((s, o) => s + o.leerlingen.length, 0) - a.opdrachten.reduce((s, o) => s + o.leerlingen.length, 0) ||
      a.vak.localeCompare(b.vak, 'nl')
  );
}

import { describe, expect, it } from 'vitest';
import { groepeerPerVak, type LeerlingItem } from '../netlify/functions/lib/pervak';

const item = (vak: string, titel: string, extra: Partial<LeerlingItem> = {}): LeerlingItem => ({
  uid: titel, type: 'groteToets', titel, beschrijving: '', datum: '2027-01-26', status: 'todo', klaarOp: null, hulp: false,
  momenten: null, teLaat: false, vak, ...extra,
});

describe('per vak', () => {
  it('voegt dezelfde toets van verschillende leerlingen samen en zet focusvakken eerst', () => {
    const g = groepeerPerVak([
      { id: 'A', naam: 'Zeynep', focus: ['Frans'], items: [item('Frans', 'Unité 4'), item('Engels', 'Verbs', { type: 'kleineToets' })] },
      { id: 'B', naam: 'Arif', focus: ['Frans', 'Wiskunde'], items: [item('Frans', 'unité  4 ', { hulp: true, beschrijving: 'Leer p. 40' }), item('Wiskunde', 'H3', { datum: '2027-01-25' })] },
      { id: 'C', naam: 'Kim', focus: [], items: [item('Frans', 'Unité 4', { datum: '2027-01-27' })] },
    ]);
    expect(g.map((x) => [x.vak, x.focusLeerlingen])).toEqual([['Frans', 2], ['Wiskunde', 1], ['Engels', 0]]);
    const frans = g[0].opdrachten;
    expect(frans).toHaveLength(2); // andere dag = andere opdracht
    expect(frans[0].leerlingen.map((l) => l.naam)).toEqual(['Arif', 'Zeynep']); // hulp eerst
    expect(frans[0].beschrijving).toBe('Leer p. 40');
    expect(frans[0].leerlingen[1]).toMatchObject({ id: 'A', focus: true, hulp: false });
    expect(frans[1].leerlingen[0]).toMatchObject({ id: 'C', focus: false });
  });
  it('lege invoer', () => {
    expect(groepeerPerVak([])).toEqual([]);
  });
});

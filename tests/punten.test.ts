import { describe, expect, it } from 'vitest';
import type { Opdracht } from '../netlify/functions/lib/ics-parser';
import {
  geldigProcent, geldigPunt, laagPunt, leegPuntenDoc, leesGetal, openToetsen, perVak, procentVan, voorbijeToetsen, type Punt,
} from '../netlify/functions/lib/punten';

const punt = (vak: string, datum: string, p: number, max = 20): Punt => ({
  punt: p, max, door: 'leerling', wie: null, op: 'x', vak, titel: 't', datum, type: 'kleineToets',
});
const opdr = (uid: string, datum: string, type: Opdracht['type'], vak = 'Frans'): Opdracht => ({ uid, type, typeRuw: '', vak, titel: uid, beschrijving: '', datum });

describe('punten invullen', () => {
  it('leest getallen met komma of punt, afgerond op een half punt', () => {
    expect(leesGetal('14,5')).toBe(14.5);
    expect(leesGetal(' 7 ')).toBe(7);
    expect(leesGetal('7.26')).toBe(7.5);
    expect(leesGetal('-3')).toBeNull();
    expect(leesGetal('abc')).toBeNull();
    expect(leesGetal('')).toBeNull();
  });
  it('punt moet tussen 0 en het maximum liggen', () => {
    expect(geldigPunt('14,5', '20')).toEqual({ punt: 14.5, max: 20 });
    expect(geldigPunt(0, 10)).toEqual({ punt: 0, max: 10 });
    expect(geldigPunt(21, 20)).toBeNull();
    expect(geldigPunt(5, 0)).toBeNull();
    expect(geldigPunt(5, 5000)).toBeNull();
    expect(geldigProcent('62,5')).toBe(62.5);
    expect(geldigProcent(101)).toBeNull();
  });
  it('procent', () => {
    expect(procentVan({ punt: 14, max: 20 })).toBe(70);
    expect(procentVan({ punt: 1, max: 3 })).toBe(33.3);
  });
});

describe('overzicht', () => {
  it('gemiddelde en trend per vak', () => {
    const doc = { ...leegPuntenDoc(), toetsen: { a: punt('Frans', '2027-01-10', 10), b: punt('Frans', '2027-01-20', 16), c: punt('Wiskunde', '2027-01-12', 7, 10) } };
    expect(perVak(doc)).toEqual({ Frans: { procent: 65, aantal: 2, trend: 'beter' }, Wiskunde: { procent: 70, aantal: 1, trend: null } });
    const slechter = { ...doc, toetsen: { ...doc.toetsen, d: punt('Frans', '2027-01-25', 6) } };
    expect(perVak(slechter).Frans.trend).toBe('slechter');
  });
  it('laag punt van de laatste 30 dagen', () => {
    const doc = { ...leegPuntenDoc(), toetsen: { a: punt('Frans', '2027-01-10', 8), b: punt('Wiskunde', '2026-11-01', 2) } };
    expect(laagPunt(doc, '2027-01-20')).toEqual({ vak: 'Frans', tekst: '8/20' });
    expect(laagPunt(doc, '2027-03-01')).toBeNull();
    expect(laagPunt(null, '2027-01-20')).toBeNull();
  });
  it('voorbije en open toetsen', () => {
    const o = [
      opdr('k', '2027-01-12', 'kleineToets'),
      opdr('t', '2027-01-13', 'taak'),
      opdr('m', '2027-01-14', 'meebrengen'),
      opdr('v', '2027-01-25', 'groteToets'), // nog niet voorbij
      opdr('g', '2027-01-15', 'groteToets'),
      opdr('x', '2027-01-16', 'kleineToets'),
    ];
    const voorbij = voorbijeToetsen(o, [], '2027-01-20', '2026-09-01');
    expect(voorbij.map((t) => t.uid)).toEqual(['x', 'g', 't', 'k']);
    const doc = { ...leegPuntenDoc(), toetsen: { g: punt('Frans', '2027-01-15', 12) }, geenPunt: { x: true as const } };
    // De taak vraagt geen punt; g heeft er al een; x: "geen punt".
    expect(openToetsen(voorbij, doc, '2027-01-20', 21).map((t) => t.uid)).toEqual(['k']);
    expect(openToetsen(voorbij, doc, '2027-03-20', 21)).toEqual([]);
  });
});

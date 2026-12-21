import { describe, expect, it } from 'vitest';
import { dagLabel, duur, isoWeek, maandagVan, weekLabel } from '../shared/datum';

describe('datums', () => {
  it('ISO-weken (ook rond nieuwjaar)', () => {
    expect(isoWeek('2027-01-13')).toBe('2027-W02');
    expect(isoWeek('2027-01-03')).toBe('2026-W53');
    expect(isoWeek('2026-12-28')).toBe('2026-W53');
    expect(isoWeek('2026-12-21')).toBe('2026-W52');
  });
  it('maandag en labels', () => {
    expect(maandagVan('2027-01-17')).toBe('2027-01-11');
    expect(weekLabel('2027-01-11')).toBe('Week van 11 t.e.m. 17 januari');
    expect(weekLabel('2026-12-28')).toBe('Week van 28 december t.e.m. 3 januari');
    expect(dagLabel('2027-01-13')).toBe('woensdag 13 jan');
    expect(duur(270)).toBe('4 u 30');
    expect(duur(45)).toBe('45 min');
    expect(duur(120)).toBe('2 u');
  });
});

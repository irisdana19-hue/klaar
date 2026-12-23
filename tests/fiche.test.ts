import { describe, expect, it } from 'vitest';
import type { Taak, TaakStatus } from '../shared/types';
import { samenvoegen, voegToe } from '../netlify/functions/lib/archief';
import {
  cijfersVan, geldigeFocus, itemVan, kleurVan, opvolgingPerVak, opvolgingStart, semester1, semesterSamenvatting, stelFocusVoor,
} from '../netlify/functions/lib/fiche';
import type { Opdracht } from '../netlify/functions/lib/ics-parser';

const kaart = (id: string, dag: string, deadline: string, extra: Partial<Taak> = {}): Taak => ({
  id, soort: 'taak', vak: 'Wiskunde', titel: 't', beschrijving: '', dag, deadline, minuten: 30, ...extra,
});
const klaar = (dag: string, hulp = false): TaakStatus => ({ status: 'klaar', hulp, ts: `${dag}T15:00:00.000Z` });
const opdr = (uid: string, datum: string, extra: Partial<Opdracht> = {}): Opdracht => ({
  uid, type: 'taak', typeRuw: 'Taak', vak: 'Wiskunde', titel: uid, beschrijving: '', datum, ...extra,
});

describe('periodes', () => {
  it('semester 1 en de start van de opvolging', () => {
    expect(semester1('2026-12-23')).toEqual({ van: '2026-09-01', tot: '2026-12-31' });
    expect(semester1('2027-03-10')).toEqual({ van: '2026-09-01', tot: '2026-12-31' });
    expect(opvolgingStart('2027-03-10')).toBe('2027-01-01');
    expect(semester1('2027-09-02').van).toBe('2027-09-01');
  });
  it('kleur', () => {
    expect(kleurVan(0, 0)).toBe('grijs');
    expect(kleurVan(4, 5)).toBe('groen');
    expect(kleurVan(3, 5)).toBe('oranje');
    expect(kleurVan(2, 5)).toBe('rood');
  });
});

describe('volgt ze haar schema?', () => {
  const vandaag = '2027-01-14';
  it('telt volgens planning, op tijd, niet begonnen en hulp', () => {
    const k = [
      kaart('a', '2027-01-11', '2027-01-12'), // klaar op de dag zelf
      kaart('b', '2027-01-11', '2027-01-13'), // klaar te laat voor de planning, wel voor de deadline
      kaart('c', '2027-01-12', '2027-01-13'), // niets gedaan
      kaart('d', '2027-01-15', '2027-01-18'), // nog niet aan de beurt, wel hulp gevraagd
      kaart('toets', '2027-01-13', '2027-01-13', { soort: 'kleineToets', minuten: 0 }), // de toets zelf telt niet
    ];
    const st: Record<string, TaakStatus> = {
      a: klaar('2027-01-11'),
      b: klaar('2027-01-13'),
      d: { status: 'todo', hulp: true, ts: '2027-01-12T10:00:00Z' },
    };
    expect(cijfersVan(k, st, vandaag)).toEqual({ gepland: 3, volgensPlanning: 1, deadlineVoorbij: 3, opTijd: 2, nietBegonnen: 1, hulp: 1 });
  });
  it('per vak en per week; weken vóór de opvolging zijn grijs', () => {
    const r = opvolgingPerVak([kaart('a', '2027-01-11', '2027-01-12')], { a: klaar('2027-01-11') }, vandaag, ['Wiskunde', 'Frans']);
    expect(r.Wiskunde.weken).toHaveLength(6);
    expect(r.Wiskunde.weken.at(-1)).toMatchObject({ maandag: '2027-01-11', gepland: 1, volgensPlanning: 1, kleur: 'groen' });
    expect(r.Wiskunde.weken[0].kleur).toBe('grijs'); // december: nog geen opvolging
    expect(r.Frans.totaal.kleur).toBe('grijs');
  });
});

describe('opdrachten op de fiche', () => {
  const vandaag = '2027-01-20';
  it('toets met studeermomenten', () => {
    const k = [
      kaart('T#1', '2027-01-14', '2027-01-18', { soort: 'studeren', voor: { id: 'T', soort: 'groteToets', titel: 'x', deel: 1, van: 2 } }),
      kaart('T#2', '2027-01-15', '2027-01-18', { soort: 'studeren', voor: { id: 'T', soort: 'groteToets', titel: 'x', deel: 2, van: 2 } }),
      kaart('T', '2027-01-18', '2027-01-18', { soort: 'groteToets', minuten: 0 }),
    ];
    const i = itemVan(opdr('T', '2027-01-18', { type: 'groteToets' }), k, { 'T#1': klaar('2027-01-14', true) }, vandaag, 'groteToets');
    expect(i).toMatchObject({ status: 'bezig', momenten: { klaar: 1, totaal: 2 }, hulp: true, teLaat: true, klaarOp: null });
  });
  it('taak klaar; en vóór de opvolging: geen status', () => {
    const k = [kaart('A', '2027-01-15', '2027-01-16')];
    expect(itemVan(opdr('A', '2027-01-16'), k, { A: klaar('2027-01-15') }, vandaag, 'taak')).toMatchObject({ status: 'klaar', klaarOp: '2027-01-15', teLaat: false });
    expect(itemVan(opdr('B', '2026-12-10'), [kaart('B', '2026-12-09', '2026-12-10')], {}, vandaag, 'taak')).toMatchObject({ status: null, teLaat: false });
  });
});

describe('focusvakken', () => {
  it('voorstel: meeste toetsen, taken en hulpvragen', () => {
    const o = [
      opdr('1', '2027-01-05', { vak: 'Frans', type: 'groteToets' }),
      opdr('2', '2027-01-06', { vak: 'Frans' }),
      opdr('3', '2027-01-06', { vak: 'Wiskunde' }),
      opdr('4', '2027-01-07', { vak: 'Engels' }),
      opdr('5', '2027-01-07', { vak: 'Chemie', type: 'meebrengen' }),
    ];
    const hulp = [kaart('h', '2027-01-08', '2027-01-09', { vak: 'Engels' })];
    expect(stelFocusVoor(o, hulp, { h: { status: 'todo', hulp: true, ts: 'x' } }, '2027-01-10')).toEqual(['Engels', 'Frans', 'Wiskunde']);
  });
  it('keuze controleren', () => {
    expect(geldigeFocus([' Frans ', 'Frans', 'Wiskunde'])).toEqual(['Frans', 'Wiskunde']);
    expect(geldigeFocus([])).toEqual([]);
    expect(geldigeFocus(['a', 'b', 'c', 'd'])).toBeNull();
    expect(geldigeFocus(['x'.repeat(61)])).toBeNull();
    expect(geldigeFocus('Frans')).toBeNull();
    expect(geldigeFocus([3])).toBeNull();
  });
});

describe('archief en semester 1', () => {
  const nu = new Date('2027-01-10T12:00:00Z');
  it('voegt toe, houdt oude opdrachten, vergeet heel oude', () => {
    const eerste = voegToe(null, [opdr('a', '2026-10-01'), opdr('b', '2026-11-01')], nu, '2027-01-10');
    expect(eerste.veranderd).toBe(true);
    // Smartschool stuurt "a" niet meer mee: blijft in het archief.
    const tweede = voegToe(eerste.archief, [opdr('b', '2026-11-01')], nu, '2027-01-10');
    expect(tweede.veranderd).toBe(false);
    expect(Object.keys(tweede.archief.opdrachten).sort()).toEqual(['a', 'b']);
    const gewijzigd = voegToe(tweede.archief, [opdr('b', '2026-11-02')], nu, '2027-01-10');
    expect(gewijzigd.veranderd).toBe(true);
    const later = voegToe(gewijzigd.archief, [], nu, '2027-11-20');
    expect(Object.keys(later.archief.opdrachten)).toEqual(['b']);
    expect(samenvoegen(gewijzigd.archief, [opdr('c', '2026-09-15')]).map((o) => o.uid)).toEqual(['c', 'a', 'b']);
  });
  it('samenvatting per vak', () => {
    const o = [
      opdr('1', '2026-10-01', { vak: 'Frans', type: 'kleineToets', titel: 'passé composé' }),
      opdr('2', '2026-12-15', { vak: 'Frans', type: 'examen', titel: 'Examen Frans' }),
      opdr('3', '2026-10-03', { vak: 'Wiskunde' }),
      opdr('4', '2026-10-04', { vak: 'Wiskunde', type: 'meebrengen' }),
      opdr('5', '2027-01-15', { vak: 'Frans' }), // semester 2
    ];
    const s = semesterSamenvatting(o, '2027-01-20', (x) => x.type);
    expect(s.vanaf).toBe('2026-10-01');
    expect(s.vakken[0]).toMatchObject({ vak: 'Frans', kleineToetsen: 1, examens: 1, taken: 0 });
    expect(s.vakken[0].onderwerpen.map((x) => x.titel)).toEqual(['passé composé', 'Examen Frans']);
    expect(s.vakken[1]).toMatchObject({ vak: 'Wiskunde', taken: 1, anders: 1, onderwerpen: [{ titel: '3' }] });
  });
});

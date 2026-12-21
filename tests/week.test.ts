import { describe, expect, it } from 'vitest';
import type { Taak } from '../shared/types';
import type { Agenda } from '../netlify/functions/lib/ics-parser';
import { werkGezienBij } from '../netlify/functions/lib/smartschool';
import { aandachtVolgorde, coachCijfers, dagOverzicht, pasStatusToe, splitsWeek, vakantieInWeek, type StatusDoc } from '../netlify/functions/lib/week';

const taak = (id: string, dag: string, extra: Partial<Taak> = {}): Taak => ({
  id, soort: 'taak', vak: 'Wiskunde', titel: id, beschrijving: '', dag, deadline: dag, minuten: 30, ...extra,
});

describe('week', () => {
  const alle: Taak[] = [
    taak('gt#1', '2027-01-08', { soort: 'studeren', voor: { id: 'gt', soort: 'groteToets', titel: 'x', deel: 1, van: 3 } }),
    taak('gt#2', '2027-01-11', { soort: 'studeren', voor: { id: 'gt', soort: 'groteToets', titel: 'x', deel: 2, van: 3 } }),
    taak('gt#3', '2027-01-12', { soort: 'studeren', voor: { id: 'gt', soort: 'groteToets', titel: 'x', deel: 3, van: 3 } }),
    taak('gt', '2027-01-13', { soort: 'groteToets', minuten: 0 }),
    taak('los', '2027-01-25'),
  ];

  it('splitst taken van de week en verwante taken erbuiten', () => {
    const { taken, buiten } = splitsWeek(alle, '2027-01-11');
    expect(taken.map((t) => t.id)).toEqual(['gt#2', 'gt#3', 'gt']);
    expect(buiten.map((t) => t.id)).toEqual(['gt#1']); // "los" hoort er niet bij
  });

  it('dagoverzicht: minuten en toetsdag', () => {
    const d = dagOverzicht(splitsWeek(alle, '2027-01-11').taken, '2027-01-11');
    expect(d[0]).toMatchObject({ datum: '2027-01-11', minuten: 30, toetsdag: false });
    expect(d[2]).toMatchObject({ datum: '2027-01-13', minuten: 0, toetsdag: true });
    expect(d).toHaveLength(7);
  });

  it('coachcijfers: klaar, te laat (niet voor de toets zelf), hulp', () => {
    const { taken } = splitsWeek(alle, '2027-01-11');
    const c = coachCijfers(
      taken,
      { 'gt#2': { status: 'klaar', hulp: false, ts: 'x' }, 'gt#3': { status: 'bezig', hulp: true, ts: 'x' } },
      '2027-01-11',
      '2027-01-14'
    );
    expect(c.totaal).toEqual({ gepland: 3, klaar: 1, teLaat: 1, hulp: 1 }); // gt#3 te laat; toets "gt" niet
    expect(c.dagen[1]).toMatchObject({ gepland: 1, klaar: 0, teLaat: 1, hulp: 1 });
  });

  it('wie hulp vraagt of achterloopt staat bovenaan', () => {
    const r = (naam: string, gepland: number, klaar: number, teLaat: number, hulp: number) => ({ naam, totaal: { gepland, klaar, teLaat, hulp } });
    const lijst = [r('Ok', 8, 4, 0, 0), r('Hulp', 8, 2, 0, 1), r('Laat', 8, 1, 2, 0), r('Weinig', 8, 1, 0, 0)];
    expect(lijst.sort(aandachtVolgorde).map((x) => x.naam)).toEqual(['Laat', 'Hulp', 'Weinig', 'Ok']);
  });

  it('vakantie in de week', () => {
    const v = [{ titel: 'Kerstvakantie', van: '2026-12-21', tot: '2027-01-03' }];
    expect(vakantieInWeek(v, '2026-12-28')?.heleWeek).toBe(true);
    expect(vakantieInWeek(v, '2027-01-04')).toBeNull();
    expect(vakantieInWeek([{ titel: 'Krokusvakantie', van: '2027-02-10', tot: '2027-02-14' }], '2027-02-08')?.heleWeek).toBe(false);
  });
});

describe('statussen', () => {
  it('bewaart status + logboek; een oudere wijziging (offline doorgestuurd) overschrijft geen nieuwere', () => {
    const doc: StatusDoc = { taken: {}, journaal: [] };
    expect(pasStatusToe(doc, { taakId: 'a', status: 'bezig', hulp: false, ts: '2027-01-12T10:00:00.000Z' }, 'n')).toBe(true);
    expect(pasStatusToe(doc, { taakId: 'a', status: 'klaar', hulp: true, ts: '2027-01-12T10:05:00.000Z' }, 'n')).toBe(true);
    expect(pasStatusToe(doc, { taakId: 'a', status: 'todo', hulp: false, ts: '2027-01-12T10:01:00.000Z' }, 'n')).toBe(false);
    expect(doc.taken.a).toMatchObject({ status: 'klaar', hulp: true });
    expect(doc.journaal.map((j) => `${j.van}→${j.naar}`)).toEqual(['null→bezig', 'bezig→klaar']);
  });
});

describe('eerste keer gezien', () => {
  it('nieuwe opdrachten krijgen vandaag, oude houden hun dag', () => {
    const agenda = { opdrachten: [{ uid: 'a', datum: '2027-01-20' }, { uid: 'b', datum: '2027-01-22' }] } as unknown as Agenda;
    expect(werkGezienBij({ a: '2027-01-05' }, agenda, '2027-01-12')).toEqual({ a: '2027-01-05', b: '2027-01-12' });
  });
});

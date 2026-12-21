import { describe, expect, it } from 'vitest';
import type { Opdracht } from '../netlify/functions/lib/ics-parser';
import { plan, totaleMinuten, verdeel } from '../netlify/functions/lib/planner';
import { tijden } from '../netlify/functions/lib/tijden';

const opd = (o: Partial<Opdracht> & Pick<Opdracht, 'uid' | 'type' | 'vak' | 'datum'>): Opdracht => ({
  typeRuw: o.type, titel: 'Titel ' + o.uid, beschrijving: '', ...o,
});

describe('tijden en verdeling', () => {
  it('past de coëfficiënt toe en rondt af op 5 min', () => {
    expect(totaleMinuten('kleineToets', 'Chemie', tijden)).toBe(70); // 45 × 1,5 = 67,5
    expect(totaleMinuten('groteToets', 'Chemie', tijden)).toBe(180); // 120 × 1,5
    expect(totaleMinuten('taak', 'Engels', tijden)).toBe(35); // 30 × 1,2 = 36
    expect(totaleMinuten('taak', 'Lichamelijke Opvoeding', tijden)).toBe(15);
    expect(totaleMinuten('meebrengen', 'Lichamelijke Opvoeding', tijden)).toBe(5); // nooit 0
    expect(totaleMinuten('taak', 'Onbekend vak', tijden)).toBe(30);
  });

  it('verdeelt in veelvouden van 5 en behoudt het totaal', () => {
    expect(verdeel(70, 2, 5)).toEqual([35, 35]);
    expect(verdeel(45, 2, 5)).toEqual([25, 20]);
    expect(verdeel(180, 4, 5)).toEqual([45, 45, 45, 45]);
  });
});

describe('plan', () => {
  it('kleine toets: toets op de dag zelf + 2 studeermomenten (J-2, J-1)', () => {
    const t = plan([opd({ uid: 'kt', type: 'kleineToets', vak: 'Chemie', datum: '2027-01-13' })], { tijden });
    expect(t.map((x) => [x.id, x.soort, x.dag, x.minuten])).toEqual([
      ['kt#1', 'studeren', '2027-01-11', 35],
      ['kt#2', 'studeren', '2027-01-12', 35],
      ['kt', 'kleineToets', '2027-01-13', 0],
    ]);
    expect(t[1].voor).toMatchObject({ id: 'kt', soort: 'kleineToets', deel: 2, van: 2 });
    expect(t[1].voor?.tip).toBeTruthy();
  });

  it('grote toets: 4 momenten tussen J-5 en J-1, rand in vakkleur', () => {
    const t = plan([opd({ uid: 'gt', type: 'groteToets', vak: 'Chemie', datum: '2027-01-20' })], { tijden });
    const st = t.filter((x) => x.soort === 'studeren');
    expect(st.map((x) => x.dag)).toEqual(['2027-01-15', '2027-01-16', '2027-01-18', '2027-01-19']);
    expect(st.map((x) => x.minuten)).toEqual([45, 45, 45, 45]);
    expect(st.map((x) => x.voor?.deel)).toEqual([1, 2, 3, 4]);
    expect(t.find((x) => x.id === 'gt')).toMatchObject({ groot: true, minuten: 0 });
  });

  it('taak en meebrengen: op J-1, met de deadline erbij', () => {
    const t = plan(
      [opd({ uid: 'tk', type: 'taak', vak: 'Wiskunde', datum: '2027-01-14' }), opd({ uid: 'mb', type: 'meebrengen', vak: 'Nederlands', datum: '2027-01-11' })],
      { tijden }
    );
    expect(t.find((x) => x.id === 'tk')).toMatchObject({ soort: 'taak', dag: '2027-01-13', deadline: '2027-01-14', minuten: 45 });
    expect(t.find((x) => x.id === 'mb')).toMatchObject({ soort: 'meebrengen', dag: '2027-01-10', minuten: 5 });
  });

  it('lectuur: 3 delen van het werk zelf', () => {
    const t = plan([opd({ uid: 'lc', type: 'lectuur', vak: 'Nederlands', datum: '2027-01-22' })], { tijden });
    expect(t.map((x) => [x.id, x.soort, x.dag, x.deel, x.van])).toEqual([
      ['lc#1', 'lectuur', '2027-01-19', 1, 3],
      ['lc#2', 'lectuur', '2027-01-20', 2, 3],
      ['lc#3', 'lectuur', '2027-01-21', 3, 3],
    ]);
    expect(t.reduce((s, x) => s + x.minuten, 0)).toBe(55); // 45 × 1,2 = 54 → 55
  });

  it('toets tijdens een examenperiode wordt een examen (7 dagen ervoor)', () => {
    const t = plan([opd({ uid: 'ex', type: 'groteToets', vak: 'Frans', datum: '2027-06-16' })], {
      tijden, evaluaties: [{ titel: 'Evaluaties', van: '2027-06-14', tot: '2027-06-25' }],
    });
    expect(t.find((x) => x.id === 'ex')?.soort).toBe('examen');
    const st = t.filter((x) => x.soort === 'studeren');
    expect(st).toHaveLength(6);
    expect(st[0].dag >= '2027-06-09' && st.at(-1)!.dag === '2027-06-15').toBe(true);
    expect(st.reduce((s, x) => s + x.minuten, 0)).toBe(270); // 180 × 1,5
  });

  it('nooit een moment vóór de dag dat de opdracht verscheen', () => {
    const t = plan([opd({ uid: 'gt', type: 'groteToets', vak: 'Chemie', datum: '2027-01-20' })], {
      tijden, eersteGezien: { gt: '2027-01-18' },
    });
    const st = t.filter((x) => x.soort === 'studeren');
    expect(st.map((x) => x.dag)).toEqual(['2027-01-18', '2027-01-19']); // 2 dagen over → 2 momenten
    expect(st.reduce((s, x) => s + x.minuten, 0)).toBe(180); // totaal blijft
    expect(st.every((x) => x.voor?.van === 2)).toBe(true);
  });

  it('toets vandaag pas gezien: alleen de toets, geen studeermomenten', () => {
    const t = plan([opd({ uid: 'kt', type: 'kleineToets', vak: 'Frans', datum: '2027-01-13' })], { tijden, eersteGezien: { kt: '2027-01-13' } });
    expect(t.map((x) => x.id)).toEqual(['kt']);
  });

  it('taak voor vandaag, vandaag pas gezien: staat op vandaag', () => {
    const t = plan([opd({ uid: 'tk', type: 'taak', vak: 'Frans', datum: '2027-01-13' })], { tijden, eersteGezien: { tk: '2027-01-13' } });
    expect(t[0]).toMatchObject({ dag: '2027-01-13' });
  });

  it('plafond 90 min: schuift momenten naar vrije dagen ervoor', () => {
    const t = plan(
      [
        opd({ uid: 'a', type: 'groteToets', vak: 'Wiskunde', datum: '2027-01-22' }), // 4 × 45
        opd({ uid: 'b', type: 'groteToets', vak: 'Chemie', datum: '2027-01-22' }), // 4 × 45
        opd({ uid: 'c', type: 'kleineToets', vak: 'Frans', datum: '2027-01-22' }), // 2 × 35
      ],
      { tijden }
    );
    const perDag = new Map<string, number>();
    for (const x of t) perDag.set(x.dag, (perDag.get(x.dag) ?? 0) + x.minuten);
    for (const [, m] of perDag) expect(m).toBeLessThanOrEqual(90);
    // totaal blijft gelijk en elke opdracht houdt haar delen op verschillende dagen
    expect(t.reduce((s, x) => s + x.minuten, 0)).toBe(180 + 180 + 70);
    for (const id of ['a', 'b', 'c']) {
      const dagen = t.filter((x) => x.voor?.id === id).map((x) => x.dag);
      expect(new Set(dagen).size).toBe(dagen.length);
      expect(dagen.every((d) => d < '2027-01-22')).toBe(true);
    }
  });

  it('id\'s blijven gelijk bij een tweede berekening', () => {
    const o = [opd({ uid: 'gt', type: 'groteToets', vak: 'Chemie', datum: '2027-01-20' })];
    expect(plan(o, { tijden }).map((x) => x.id)).toEqual(plan(o, { tijden }).map((x) => x.id));
  });
});

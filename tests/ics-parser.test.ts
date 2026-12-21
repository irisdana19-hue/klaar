import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseIcs, volgendeBijles } from '../netlify/functions/lib/ics-parser';
import { tijden } from '../netlify/functions/lib/tijden';

// Volledig uitgevonden agenda (geen echte leerling, leerkracht of school).
const ics = readFileSync(new URL('./fixtures/test-agenda.ics.txt', import.meta.url), 'utf8');
const agenda = parseIcs(ics, { van: '2026-12-01', tot: '2027-07-01', typeAliassen: tijden.typeAliassen });
const per = (uid: string) => agenda.opdrachten.find((o) => o.uid.startsWith(uid))!;

describe('ICS-parser', () => {
  it('vindt alleen echte opdrachten (geen leeg moment, lesinhoud of geannuleerde toets)', () => {
    expect(agenda.opdrachten.map((o) => o.uid.split('@')[0]).sort()).toEqual(
      ['examen-fra-014', 'gt-chemie-002', 'kt-chemie-001', 'laat-ges-007', 'lectuur-ned-006', 'mee-ned-004', 'onbekend-eng-005', 'taak-wis-003'].sort()
    );
  });

  it('leest type, vak en titel zonder voorvoegsel', () => {
    expect(per('kt-chemie')).toMatchObject({ type: 'kleineToets', vak: 'Chemie', titel: 'Symbolen en elementen', datum: '2027-01-13', tijd: '08:25' });
    expect(per('gt-chemie')).toMatchObject({ type: 'groteToets', titel: 'Hoofdstuk 3' });
    expect(per('mee-ned')).toMatchObject({ type: 'meebrengen', vak: 'Nederlands', titel: 'Leesboek' });
    expect(per('lectuur-ned')).toMatchObject({ type: 'lectuur' });
  });

  it('zet een onbekend opdrachttype om naar "taak"', () => {
    expect(per('onbekend-eng')).toMatchObject({ type: 'taak', typeRuw: 'Huiswerkbundel', vak: 'Engels', titel: 'Unit 6' });
  });

  it('voegt gevouwen regels samen', () => {
    expect(per('gt-chemie').beschrijving).toBe('Leer hoofdstuk 3: atomen en het periodiek systeem. Maak de oefeningen op p. 52–54.');
    expect(per('kt-chemie').beschrijving).toBe('Leer de symbolen van de eerste 20 elementen.');
  });

  it('geeft nooit namen van leerkrachten of klassen door', () => {
    const alles = JSON.stringify(agenda);
    expect(alles).not.toMatch(/Testleerkracht|Voorbeeld|Leerkracht|Klassen|9Z|Lesinhoud/);
  });

  it('maakt van HTML gewone tekst', () => {
    expect(per('laat-ges').beschrijving).toBe('Maak de vragen & de tijdlijn.');
    expect(per('laat-ges').vak).toBe('Geschiedenis');
  });

  it('rekent UTC om naar de dag in Brussel', () => {
    // 14 jan 23:30 UTC = 15 jan 00:30 in Brussel
    expect(per('laat-ges')).toMatchObject({ datum: '2027-01-15', tijd: '00:30' });
    // zomertijd: 16 juni 06:25 UTC = 08:25 in Brussel
    expect(per('examen-fra')).toMatchObject({ datum: '2027-06-16', tijd: '08:25' });
  });

  it('vindt vakanties (DTEND telt niet mee) en examenperiodes', () => {
    expect(agenda.vakanties).toEqual([{ titel: 'Kerstvakantie', van: '2026-12-21', tot: '2027-01-03' }]);
    expect(agenda.evaluaties).toEqual([{ titel: 'Evaluaties', van: '2027-06-14', tot: '2027-06-25' }]);
  });

  it('vindt bijlessen: wekelijkse reeks (zonder uitzondering) en een losse "bijles"', () => {
    const dagen = agenda.bijlessen.map((b) => `${b.datum} ${b.tijd}`);
    expect(dagen).toContain('2027-01-06 16:30');
    expect(dagen).toContain('2027-01-13 16:30');
    expect(dagen).toContain('2027-01-16 10:00'); // kleine letters
    expect(dagen).not.toContain('2027-02-03 16:30'); // EXDATE
    expect(agenda.bijlessen).toHaveLength(10); // 9 van de reeks + 1 losse
  });

  it('vindt de volgende bijles', () => {
    expect(volgendeBijles(agenda.bijlessen, new Date('2027-01-12T10:00:00Z'))?.datum).toBe('2027-01-13');
    expect(volgendeBijles(agenda.bijlessen, new Date('2027-01-13T16:00:00Z'))?.datum).toBe('2027-01-16'); // na 16:30
  });
});

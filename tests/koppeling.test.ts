import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  beslisUpload, bewaarKoppeling, controleerLink, eigenaarVan, leesFiche, noteerControle, staatVan, testPrefix, wisKoppeling,
  type MiniStore,
} from '../netlify/functions/lib/link.mjs';
import { haalIcs, LinkWerktNiet, SmartschoolOnbereikbaar } from '../netlify/functions/lib/smartschool';

// Verzonnen links: nooit echte.
const GOED = 'https://voorbeeldschool.smartschool.be/planner/sync/ics/0a1b2c3d-1111-2222-3333-444455556666/abc';
const ANDER = 'https://voorbeeldschool.smartschool.be/planner/sync/ics/99999999-1111-2222-3333-444455556666/xyz';

describe('controleerLink', () => {
  it.each([
    [GOED, GOED],
    ['  ' + GOED + '  ', GOED],
    [GOED.replace('https://', 'webcal://'), GOED],
    [GOED.replace('https://', 'webcals://'), GOED],
    [GOED.replace('voorbeeldschool', 'VoorbeeldSchool'), GOED],
    [GOED + '#iets', GOED],
    ['https://a.b-c.smartschool.be/planner/sync/ics/x', 'https://a.b-c.smartschool.be/planner/sync/ics/x'],
  ])('aanvaardt %s', (invoer, verwacht) => {
    expect(controleerLink(invoer)).toEqual({ ok: true, url: verwacht });
  });

  it.each([
    ['', 'leeg'],
    [GOED.replace('https://', 'http://'), 'geen-https'],
    ['ftp://voorbeeldschool.smartschool.be/planner/sync/ics/x', 'geen-https'],
    ['https://smartschool.be/planner/sync/ics/x', 'geen-smartschool'], // geen subdomein
    ['https://voorbeeldschool.smartschool.be.boos.example/planner/sync/ics/x', 'geen-smartschool'],
    ['https://voorbeeldschoolsmartschool.be/planner/sync/ics/x', 'geen-smartschool'],
    ['https://boos.example/planner/sync/ics/x?h=voorbeeldschool.smartschool.be', 'geen-smartschool'],
    ['https://voorbeeldschool.smartschool.be@boos.example/planner/sync/ics/x', 'vorm'],
    ['https://iemand:geheim@voorbeeldschool.smartschool.be/planner/sync/ics/x', 'vorm'],
    ['https://voorbeeldschool.smartschool.be:8443/planner/sync/ics/x', 'poort'],
    ['https://127.0.0.1/planner/sync/ics/x', 'geen-smartschool'],
    ['https://voorbeeldschool.smartschool.be/planner/sync/ics/', 'pad'],
    ['https://voorbeeldschool.smartschool.be/index.php?module=Planner', 'pad'],
    ['https://voorbeeldschool.smartschool.be/planner/sync/ics/../../login', 'vorm'],
    ['https://voorbeeldschool.smartschool.be/planner/sync/ics/%2e%2e/login', 'vorm'],
    ['https://voorbeeldschool.smartschool.be\\@boos.example/planner/sync/ics/x', 'vorm'],
    ['https://voorbeeldschool.smartschool.be/planner/sync/ics/a b', 'vorm'],
    ['javascript:alert(1)', 'geen-https'],
    ['geen link', 'vorm'],
    [GOED + 'x'.repeat(500), 'te-lang'],
  ])('weigert %s', (invoer, reden) => {
    expect(controleerLink(invoer)).toEqual({ ok: false, reden });
  });

  it('weigert iets dat geen tekst is', () => {
    expect(controleerLink(undefined).ok).toBe(false);
    expect(controleerLink({ link: GOED }).ok).toBe(false);
  });

  it('nep-Smartschool alleen onder netlify dev', () => {
    const env = { KLAAR_TEST_ICS_PREFIX: 'http://localhost:8099/planner/sync/ics/' };
    expect(testPrefix(env)).toBeUndefined();
    expect(testPrefix({ ...env, NETLIFY_DEV: 'true' })).toBe(env.KLAAR_TEST_ICS_PREFIX);
    expect(controleerLink('http://localhost:8099/planner/sync/ics/a', { testPrefix: env.KLAAR_TEST_ICS_PREFIX }).ok).toBe(true);
    expect(controleerLink('http://localhost:8099/planner/sync/ics/a').ok).toBe(false);
  });
});

function nepStore(): MiniStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get(k) {
      return data.has(k) ? structuredClone(data.get(k)) : null;
    },
    async setJSON(k, v) {
      data.set(k, structuredClone(v));
    },
    async delete(k) {
      data.delete(k);
    },
  };
}

describe('koppelingen bewaren', () => {
  it('een link hoort maar bij één leerling', async () => {
    const s = nepStore();
    expect(await bewaarKoppeling(s, 'L1', GOED, 'leerling')).toBe('ok');
    expect(await bewaarKoppeling(s, 'L2', GOED, 'leerling')).toBe('bezet');
    expect(await bewaarKoppeling(s, 'L1', GOED, 'leerling')).toBe('ok'); // opnieuw dezelfde: mag
    expect(await eigenaarVan(s, GOED)).toBe('L1');
    expect((await leesFiche(s, 'L2'))).toBeNull();
  });

  it('vervangen geeft de oude link vrij', async () => {
    const s = nepStore();
    await bewaarKoppeling(s, 'L1', GOED, 'leerling');
    await bewaarKoppeling(s, 'L1', ANDER, 'leerling');
    expect(await eigenaarVan(s, GOED)).toBeNull();
    expect(await bewaarKoppeling(s, 'L2', GOED, 'leerling')).toBe('ok');
  });

  it('wissen: staat "ontbreekt" en de link is weer vrij', async () => {
    const s = nepStore();
    await bewaarKoppeling(s, 'L1', GOED, 'upload');
    await wisKoppeling(s, 'L1');
    const fiche = await leesFiche(s, 'L1');
    expect(fiche).toHaveProperty('gewist');
    expect(staatVan(fiche)).toBe('ontbreekt');
    expect(await eigenaarVan(s, GOED)).toBeNull();
  });

  it('een verouderde index blokkeert niet', async () => {
    const s = nepStore();
    await bewaarKoppeling(s, 'L1', GOED, 'leerling');
    s.data.set('leerling/L1', { gewist: 'x' }); // index blijft per ongeluk staan
    expect(await eigenaarVan(s, GOED)).toBeNull();
  });

  it('controle: werkt niet meer en weer hersteld', async () => {
    const s = nepStore();
    await bewaarKoppeling(s, 'L1', GOED, 'leerling');
    expect(staatVan(await leesFiche(s, 'L1'))).toBe('gekoppeld');
    await noteerControle(s, 'L1', GOED, false, 'Smartschool antwoordde 404');
    expect(staatVan(await leesFiche(s, 'L1'))).toBe('werkt-niet');
    await noteerControle(s, 'L1', ANDER, true); // andere link: niets doen
    expect(staatVan(await leesFiche(s, 'L1'))).toBe('werkt-niet');
    await noteerControle(s, 'L1', GOED, true);
    expect(staatVan(await leesFiche(s, 'L1'))).toBe('gekoppeld');
    expect(staatVan(null)).toBe('ontbreekt');
  });

  it('het uploadscript overschrijft nooit een link van de leerling', () => {
    const vanLeerling = { url: GOED, bron: 'leerling' as const, sinds: 'x' };
    const vanUpload = { url: GOED, bron: 'upload' as const, sinds: 'x' };
    expect(beslisUpload(vanLeerling, ANDER)).toBe('leerling-behouden');
    expect(beslisUpload(vanLeerling, GOED)).toBe('leerling-behouden');
    expect(beslisUpload(vanUpload, GOED)).toBe('zelfde');
    expect(beslisUpload(vanUpload, ANDER)).toBe('schrijven');
    expect(beslisUpload(null, GOED)).toBe('schrijven');
    expect(beslisUpload({ gewist: 'x' }, GOED)).toBe('schrijven');
  });
});

describe('haalIcs', () => {
  const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
  const antwoord = (status: number, body = '', headers: Record<string, string> = {}) =>
    new Response(status >= 300 && status < 400 ? null : body, { status, headers });
  const nepFetch = (...antwoorden: Response[]) => {
    const f = vi.fn();
    for (const a of antwoorden) f.mockResolvedValueOnce(a);
    vi.stubGlobal('fetch', f);
    return f;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('leest een agenda zonder automatisch door te verwijzen', async () => {
    const f = nepFetch(antwoord(200, ICS));
    expect(await haalIcs(GOED, {})).toBe(ICS);
    expect(f.mock.calls[0][1].redirect).toBe('manual');
  });

  it('volgt een doorverwijzing binnen smartschool.be', async () => {
    const f = nepFetch(antwoord(302, '', { location: '/planner/sync/ics/nieuw' }), antwoord(200, ICS));
    expect(await haalIcs(GOED, {})).toBe(ICS);
    expect(f.mock.calls[1][0]).toBe('https://voorbeeldschool.smartschool.be/planner/sync/ics/nieuw');
  });

  it('volgt GEEN doorverwijzing naar een ander domein', async () => {
    const f = nepFetch(antwoord(302, '', { location: 'https://boos.example/planner/sync/ics/x' }));
    await expect(haalIcs(GOED, {})).rejects.toBeInstanceOf(LinkWerktNiet);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('niet meer dan 2 doorverwijzingen', async () => {
    const naar = { location: GOED };
    nepFetch(antwoord(301, '', naar), antwoord(301, '', naar), antwoord(301, '', naar));
    await expect(haalIcs(GOED, {})).rejects.toBeInstanceOf(LinkWerktNiet);
  });

  it('dode link of geen agenda → LinkWerktNiet', async () => {
    nepFetch(antwoord(404));
    await expect(haalIcs(GOED, {})).rejects.toBeInstanceOf(LinkWerktNiet);
    nepFetch(antwoord(200, '<html>Log in</html>'));
    await expect(haalIcs(GOED, {})).rejects.toBeInstanceOf(LinkWerktNiet);
  });

  it('Smartschool even weg → SmartschoolOnbereikbaar (link blijft "gekoppeld")', async () => {
    nepFetch(antwoord(503));
    await expect(haalIcs(GOED, {})).rejects.toBeInstanceOf(SmartschoolOnbereikbaar);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(haalIcs(GOED, {})).rejects.toBeInstanceOf(SmartschoolOnbereikbaar);
  });
});

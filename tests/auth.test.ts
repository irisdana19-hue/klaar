import { describe, expect, it } from 'vitest';
import { leesJeton, maakJeton, zietLeerling } from '../netlify/functions/lib/auth';
import { controleerCode, hashCode, isGeldigeCode, naamSleutel } from '../netlify/functions/lib/naam-en-code.mjs';

const GEHEIM = 'test-geheim-'.padEnd(48, 'x');

describe('namen vergelijken', () => {
  it('negeert hoofdletters, accenten, koppeltekens en spaties', () => {
    expect(naamSleutel('  Zoë ')).toBe(naamSleutel('zoe'));
    expect(naamSleutel('El Amrani')).toBe(naamSleutel('el-amrani'));
    expect(naamSleutel('El  Amrani')).toBe(naamSleutel('ELAMRANI'));
    expect(naamSleutel("D'Hondt")).toBe(naamSleutel('dhondt'));
    expect(naamSleutel('Çelik')).toBe(naamSleutel('celik'));
    expect(naamSleutel('Yıldız')).toBe(naamSleutel('Yildiz'));
    expect(naamSleutel('Łukasz')).toBe(naamSleutel('Lukasz'));
    expect(naamSleutel('Benoît')).toBe('benoit');
  });
  it('houdt andere schriften', () => {
    expect(naamSleutel('سارة')).not.toBe('');
  });
  it('maakt geen verschillende namen gelijk', () => {
    expect(naamSleutel('Sara')).not.toBe(naamSleutel('Sarah'));
  });
});

describe('codes', () => {
  it('hash met zout: zelfde code geeft andere hash, maar controle lukt', async () => {
    const a = await hashCode('4721');
    const b = await hashCode('4721');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(a).not.toContain('4721');
    expect(await controleerCode('4721', a)).toBe(true);
    expect(await controleerCode('4722', a)).toBe(false);
  });
  it('zonder hash nooit geldig', async () => {
    expect(await controleerCode('0000', null)).toBe(false);
    expect(await controleerCode('0000', 'rommel')).toBe(false);
  });
  it('alleen 4 cijfers', () => {
    expect(isGeldigeCode('0123')).toBe(true);
    expect(isGeldigeCode('123')).toBe(false);
    expect(isGeldigeCode('12a4')).toBe(false);
    expect(isGeldigeCode(1234)).toBe(false);
  });
});

describe('jetons', () => {
  const nu = Date.UTC(2027, 0, 12);
  it('geldig jeton wordt gelezen', () => {
    const j = maakJeton({ sub: 'L030', rol: 'leerling', tv: 0 }, nu, GEHEIM);
    expect(leesJeton(j, nu, GEHEIM)).toMatchObject({ sub: 'L030', rol: 'leerling', tv: 0 });
  });
  it('vervalt na 90 dagen', () => {
    const j = maakJeton({ sub: 'L030', rol: 'leerling', tv: 0 }, nu, GEHEIM);
    expect(leesJeton(j, nu + 89 * 86400e3, GEHEIM)).not.toBeNull();
    expect(leesJeton(j, nu + 91 * 86400e3, GEHEIM)).toBeNull();
  });
  it('een aangepast jeton (rol → coach) wordt geweigerd', () => {
    const j = maakJeton({ sub: 'L030', rol: 'leerling', tv: 0 }, nu, GEHEIM);
    const [, sig] = j.split('.');
    const nep = Buffer.from(JSON.stringify({ sub: 'L030', rol: 'coach', tv: 0, exp: nu / 1000 + 1e6 })).toString('base64url');
    expect(leesJeton(`${nep}.${sig}`, nu, GEHEIM)).toBeNull();
  });
  it('ander geheim of rommel wordt geweigerd', () => {
    const j = maakJeton({ sub: 'L030', rol: 'leerling', tv: 0 }, nu, GEHEIM);
    expect(leesJeton(j, nu, 'ander-geheim'.padEnd(48, 'y'))).toBeNull();
    expect(leesJeton('abc', nu, GEHEIM)).toBeNull();
    expect(leesJeton('', nu, GEHEIM)).toBeNull();
    expect(leesJeton(j + '.x', nu, GEHEIM)).toBeNull();
  });
});

describe('welke leerlingen ziet een coach', () => {
  const l3 = { klas: 'Zuid - Middel 3' };
  it('zonder groepen: de coördinator ziet iedereen', () => {
    expect(zietLeerling({}, l3)).toBe(true);
    expect(zietLeerling({}, { klas: null })).toBe(true);
  });
  it('met klassen: alleen die klassen (hoofdletters en spaties maken niet uit)', () => {
    expect(zietLeerling({ groepen: ['zuid -  MIDDEL 3 '] }, l3)).toBe(true);
    expect(zietLeerling({ groepen: ['Zuid - Middel 4'] }, l3)).toBe(false);
    expect(zietLeerling({ groepen: ['Zuid - Middel 4', 'Zuid - Middel 3'] }, l3)).toBe(true);
  });
  it('een leerling zonder klas of een lege lijst: niet zichtbaar', () => {
    expect(zietLeerling({ groepen: ['Zuid - Middel 3'] }, {})).toBe(false);
    expect(zietLeerling({ groepen: [] }, l3)).toBe(false);
    expect(zietLeerling({ groepen: 'alles' as any }, l3)).toBe(false); // kapotte waarde: veilig = niets
  });
});

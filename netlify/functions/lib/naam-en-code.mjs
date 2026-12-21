// Gedeeld door de functies (TypeScript) EN de scripts (Node): één bron voor
// het vergelijken van namen en het hashen van codes.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Letters die NFD niet uit elkaar haalt.
const SPECIAAL = { ı: 'i', ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', đ: 'd', ð: 'd', ł: 'l', þ: 'th' };

/**
 * Sleutel om namen te vergelijken: hoofdletters, accenten, koppeltekens,
 * apostrofs en spaties tellen niet mee. "  Benali-El  Amrani " = "benalielamrani".
 * Andere schriften (bv. Arabisch) blijven behouden.
 * @param {string} naam
 * @returns {string}
 */
export function naamSleutel(naam) {
  return String(naam ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ıøæœßđðłþ]/g, (c) => SPECIAAL[c])
    .replace(/[^\p{L}\p{N}]/gu, '');
}

// scrypt-instellingen (standaard van Node, ± 16 MB geheugen, ± 50 ms).
const N = 16384;
const R = 8;
const P = 1;
const LENGTE = 32;

/** @returns {Promise<Buffer>} */
function scryptAsync(code, zout, n, r, p, lengte) {
  return new Promise((ok, nok) =>
    scrypt(code, zout, lengte, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? nok(err) : ok(key)))
  );
}

/**
 * Hash van een code: "scrypt$N$r$p$zout$hash" (base64url).
 * @param {string} code
 * @returns {Promise<string>}
 */
export async function hashCode(code) {
  const zout = randomBytes(16);
  const hash = await scryptAsync(String(code), zout, N, R, P, LENGTE);
  return ['scrypt', N, R, P, zout.toString('base64url'), hash.toString('base64url')].join('$');
}

// Vaste nep-hash: als de naam niet bestaat, rekenen we toch even lang (geen hint via de tijd).
const NEP = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/**
 * Controleert een code tegen een hash (in constante tijd).
 * @param {string} code
 * @param {string | null | undefined} opgeslagen
 * @returns {Promise<boolean>}
 */
export async function controleerCode(code, opgeslagen) {
  const delen = String(opgeslagen || NEP).split('$');
  if (delen.length !== 6 || delen[0] !== 'scrypt') return false;
  const [, n, r, p, zoutB64, hashB64] = delen;
  const verwacht = Buffer.from(hashB64, 'base64url');
  const zout = Buffer.from(zoutB64, 'base64url');
  const echt = await scryptAsync(String(code), zout, Number(n), Number(r), Number(p), verwacht.length || LENGTE);
  const gelijk = echt.length === verwacht.length && timingSafeEqual(echt, verwacht);
  return gelijk && !!opgeslagen;
}

/** @param {unknown} code */
export function isGeldigeCode(code) {
  return typeof code === 'string' && /^\d{4}$/.test(code);
}

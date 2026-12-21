import type { Config } from '@netlify/functions';

// Eenvoudige controle dat de functies draaien. Geeft geen gegevens terug.
export default async () =>
  Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });

export const config: Config = { path: '/api/ping' };

// GET /api/ik → wie is aangemeld (om een bewaard jeton te controleren).
import type { Config } from '@netlify/functions';
import { geenToegang, jetonUitVerzoek, vereisCoach, vereisLeerling } from './lib/auth';

export default async (req: Request) => {
  const j = jetonUitVerzoek(req);
  const headers = { 'Cache-Control': 'no-store' };
  if (j?.rol === 'coach') {
    const c = await vereisCoach(req);
    if (c) return Response.json({ rol: 'coach', voornaam: c.coach.voornaam }, { headers });
  } else if (j?.rol === 'leerling') {
    const l = await vereisLeerling(req);
    if (l) return Response.json({ rol: 'leerling', voornaam: l.leerling.voornaam, groep: l.leerling.groep ?? null }, { headers });
  }
  return geenToegang();
};

export const config: Config = { path: '/api/ik' };

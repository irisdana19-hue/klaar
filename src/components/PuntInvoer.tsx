// Klein formulier "14 / 20" voor één toets (leerling en begeleider).
import { useState } from 'preact/hooks';

export interface PuntWaarde {
  punt: number;
  max: number;
}

/** "14,5" → 14.5 (zelfde regel als op de server). */
export function getal(s: string): number | null {
  const t = s.trim().replace(',', '.');
  return /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 2) / 2 : null;
}

export const puntTekst = (p: PuntWaarde) => `${String(p.punt).replace('.', ',')}/${String(p.max).replace('.', ',')}`;
export const procent = (p: PuntWaarde) => Math.round((p.punt / p.max) * 100);

export function PuntInvoer({
  label,
  begin,
  opBewaar,
  opAnnuleer,
  extra,
}: {
  /** Voor schermlezers: over welke toets het gaat. */
  label: string;
  begin?: PuntWaarde | null;
  opBewaar: (p: PuntWaarde) => Promise<void>;
  opAnnuleer?: () => void;
  extra?: preact.ComponentChildren;
}) {
  const [punt, setPunt] = useState(begin ? String(begin.punt).replace('.', ',') : '');
  const [max, setMax] = useState(begin ? String(begin.max).replace('.', ',') : '20');
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);

  const bewaar = async (e: Event) => {
    e.preventDefault();
    const p = getal(punt);
    const m = getal(max);
    if (p === null || m === null || m <= 0) return setFout('Vul twee getallen in, bv. 14 / 20.');
    if (p > m) return setFout(`Je punt kan niet hoger zijn dan ${max}.`);
    setFout(null);
    setBezig(true);
    try {
      await opBewaar({ punt: p, max: m });
    } catch {
      setFout('Bewaren lukte niet. Probeer het opnieuw.');
    } finally {
      setBezig(false);
    }
  };

  return (
    <form class="punt-invoer" onSubmit={bewaar} aria-label={label}>
      <div class="punt-invoer__rij">
        <label class="punt-invoer__veld">
          <span class="visueel-verborgen">Punt voor {label}</span>
          <input class="inp" inputMode="decimal" autoComplete="off" value={punt} onInput={(e) => setPunt(e.currentTarget.value)} />
        </label>
        <span aria-hidden="true" class="punt-invoer__op">/</span>
        <label class="punt-invoer__veld">
          <span class="visueel-verborgen">Op hoeveel punten</span>
          <input class="inp" inputMode="decimal" autoComplete="off" value={max} onInput={(e) => setMax(e.currentTarget.value)} />
        </label>
        <button type="submit" class="knop-klein" disabled={bezig}>
          {bezig ? 'Even…' : 'Bewaren'}
        </button>
        {opAnnuleer && (
          <button type="button" class="knop-export" onClick={opAnnuleer} disabled={bezig}>
            Annuleren
          </button>
        )}
        {extra}
      </div>
      {fout && (
        <p class="punt-invoer__fout" role="alert">
          {fout}
        </p>
      )}
    </form>
  );
}

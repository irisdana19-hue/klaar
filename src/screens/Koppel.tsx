// "Koppel je Smartschool-agenda": de leerling plakt zijn ICS-link.
// De link gaat één keer naar de server en wordt daarna nergens meer getoond.
import { useEffect, useRef, useState } from 'preact/hooks';
import { GeenNetwerk, koppel, NietAangemeld, ServerFout } from '../api';
import { Ico } from '../icons';

type Fout = 'werkt-niet' | 'te-veel' | 'smartschool' | 'netwerk' | 'anders';

const FOUTTEKST: Record<Fout, string> = {
  'werkt-niet': 'Deze link werkt niet. Kopieer hem opnieuw of vraag hulp aan je begeleider.',
  'te-veel': 'Je probeerde het te vaak. Wacht een uur of vraag hulp aan je begeleider.',
  smartschool: 'Smartschool antwoordt nu niet. Probeer het straks opnieuw.',
  netwerk: 'Geen internet. Probeer het opnieuw als je online bent.',
  anders: 'Er ging iets mis. Probeer het zo nog eens.',
};

const STAPPEN = [
  <>Open <strong>Smartschool</strong>.</>,
  <>Ga naar <strong>Planner</strong>.</>,
  <>Klik op <strong>Instellingen</strong>.</>,
  <>Klik op <strong>Planner delen (ICS export)</strong>.</>,
  <>Kopieer de link.</>,
  <>Plak de link hieronder.</>,
];

export function Koppel({
  modus,
  opGelukt,
  opTerug,
  opAfmelden,
}: {
  modus: 'nieuw' | 'vervangen';
  opGelukt: (aantal: number) => void;
  opTerug?: () => void;
  opAfmelden: () => void;
}) {
  const [link, setLink] = useState('');
  const [fout, setFout] = useState<Fout | null>(null);
  const [bezig, setBezig] = useState(false);
  const veld = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Koppel je agenda · Mijn taken';
  }, []);

  const verstuur = async (e: Event) => {
    e.preventDefault();
    if (bezig) return;
    if (!link.trim()) {
      setFout('werkt-niet');
      veld.current?.focus();
      return;
    }
    setBezig(true);
    setFout(null);
    try {
      const { aantal } = await koppel(link);
      setLink('');
      opGelukt(aantal);
    } catch (e) {
      if (e instanceof NietAangemeld) return opAfmelden();
      setFout(
        e instanceof GeenNetwerk
          ? 'netwerk'
          : e instanceof ServerFout && e.code === 'te-veel'
            ? 'te-veel'
            : e instanceof ServerFout && e.code === 'smartschool-onbereikbaar'
              ? 'smartschool'
              : e instanceof ServerFout && e.status === 400
                ? 'werkt-niet'
                : 'anders'
      );
      veld.current?.focus();
    } finally {
      setBezig(false);
    }
  };

  return (
    <main class="login koppel">
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="merk">
          <span class="merk__naam">Naschoolse Begeleiding</span>
          <span class="merk__sub">Antwerpen vzw</span>
        </div>
        <span class="slogan">LEREN • GROEIEN • VERTROUWEN</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:6px">
        <h1>{modus === 'nieuw' ? 'Koppel je Smartschool-agenda' : 'Nieuwe agenda-link'}</h1>
        <p class="koppel__uitleg">
          {modus === 'nieuw'
            ? 'Dan zie je hier al je taken en toetsen. Je doet dit maar één keer.'
            : 'Plak je nieuwe link. Je oude link wordt dan vervangen.'}
        </p>
      </div>

      <ol class="stappen">
        {STAPPEN.map((s, i) => (
          <li>
            <span class="stappen__nr" aria-hidden="true">
              {i + 1}
            </span>
            <span>{s}</span>
          </li>
        ))}
      </ol>

      <form style="display:flex;flex-direction:column;gap:14px" onSubmit={verstuur} noValidate>
        <label class="veld">
          Jouw link
          <input
            ref={veld}
            class={'inp' + (fout === 'werkt-niet' ? ' inp--fout' : '')}
            type="url"
            inputMode="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            placeholder="https://…smartschool.be/planner/sync/ics/…"
            aria-invalid={fout === 'werkt-niet'}
            aria-describedby={fout ? 'koppelfout' : 'koppelgeheim'}
            value={link}
            onInput={(e) => {
              setLink(e.currentTarget.value);
              setFout(null);
            }}
          />
        </label>

        {fout && (
          <div id="koppelfout" class="loginfout" role="alert">
            <Ico d="fout" style="margin-top:2px" />
            <span>{FOUTTEKST[fout]}</span>
          </div>
        )}

        <button type="submit" class="knop-hoofd" disabled={bezig}>
          {bezig ? 'Even kijken…' : 'Koppel mijn agenda'}
          {!bezig && <Ico d="link" />}
        </button>
        <p id="koppelgeheim" class="koppel__klein">Je link blijft geheim. We tonen hem nergens.</p>
      </form>

      <div class="koppel__voet">
        <p class="koppel__klein">Lukt het niet? Vraag hulp aan je begeleider.</p>
        {opTerug ? (
          <button type="button" class="knop-tekst" onClick={opTerug}>
            <Ico d="vorige" />
            Terug naar mijn week
          </button>
        ) : (
          <button type="button" class="knop-tekst" onClick={opAfmelden}>
            <Ico d="afmelden" />
            Afmelden
          </button>
        )}
      </div>
    </main>
  );
}

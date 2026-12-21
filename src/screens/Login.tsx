import { useEffect, useRef, useState } from 'preact/hooks';
import { GeenNetwerk, login, ServerFout, type Sessie } from '../api';
import { Ico } from '../icons';

const CIJFERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function Login({ opAangemeld }: { opAangemeld: (s: Sessie) => void }) {
  const [voornaam, setVoornaam] = useState('');
  const [achternaam, setAchternaam] = useState('');
  const [code, setCode] = useState('');
  const [fout, setFout] = useState<null | 'klopt-niet' | 'te-veel' | 'netwerk' | 'server'>(null);
  const [schud, setSchud] = useState(0);
  const [bezig, setBezig] = useState(false);
  const vakjes = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = 'Inloggen · Mijn taken';
  }, []);

  const typ = (c: string) => {
    setFout(null);
    setCode((x) => (x.length < 4 ? x + c : x));
  };
  const wis = () => {
    setFout(null);
    setCode('');
  };
  const terug = () => {
    setFout(null);
    setCode((x) => x.slice(0, -1));
  };

  // Ook typen met een toetsenbord (computer) wanneer de code-vakjes focus hebben.
  const opToets = (e: KeyboardEvent) => {
    if (/^\d$/.test(e.key)) typ(e.key);
    else if (e.key === 'Backspace') terug();
    else if (e.key === 'Escape') wis();
    else return;
    e.preventDefault();
  };

  const verstuur = async (e: Event) => {
    e.preventDefault();
    if (bezig) return;
    if (!voornaam.trim() || !achternaam.trim() || code.length !== 4) {
      setFout('klopt-niet');
      setSchud((n) => n + 1);
      return;
    }
    setBezig(true);
    try {
      opAangemeld(await login(voornaam, achternaam, code));
    } catch (err) {
      setCode('');
      if (err instanceof GeenNetwerk) setFout('netwerk');
      else if (err instanceof ServerFout && err.status === 429) setFout('te-veel');
      else if (err instanceof ServerFout && err.status === 401) setFout('klopt-niet');
      else setFout('server');
      setSchud((n) => n + 1);
    } finally {
      setBezig(false);
    }
  };

  const foutTekst =
    fout === 'klopt-niet' ? (
      <>
        <strong>Dat klopt nog niet.</strong> Kijk je naam en code na. Probeer het nog eens.
      </>
    ) : fout === 'te-veel' ? (
      <>
        <strong>Te veel pogingen.</strong> Wacht 15 minuten of vraag je begeleider.
      </>
    ) : fout === 'netwerk' ? (
      <>
        <strong>Geen internet.</strong> Probeer het zo nog eens.
      </>
    ) : fout === 'server' ? (
      <>
        <strong>Er ging iets mis.</strong> Probeer het zo nog eens.
      </>
    ) : null;

  return (
    <main class="login">
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="merk">
          <span class="merk__naam">Naschoolse Begeleiding</span>
          <span class="merk__sub">Antwerpen vzw</span>
        </div>
        <span class="slogan">LEREN • GROEIEN • VERTROUWEN</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        <h1>Welkom!</h1>
        <p style="margin:0;font-size:17px;line-height:1.4;color:var(--tekst-zacht)">Je logt maar één keer in.</p>
      </div>

      <form style="display:flex;flex-direction:column;gap:16px" onSubmit={verstuur} noValidate>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
          <label class="veld">
            Voornaam
            <input class="inp" type="text" autocomplete="given-name" autocapitalize="words" spellcheck={false} placeholder="Sara"
              value={voornaam} onInput={(e) => { setVoornaam(e.currentTarget.value); setFout(null); }} />
          </label>
          <label class="veld">
            Achternaam
            <input class="inp" type="text" autocomplete="family-name" autocapitalize="words" spellcheck={false} placeholder="Demir"
              value={achternaam} onInput={(e) => { setAchternaam(e.currentTarget.value); setFout(null); }} />
          </label>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px">
          <span id="codelbl" style="font-size:16px;font-weight:700">Mijn code</span>
          <div
            key={schud}
            ref={vakjes}
            class={'codevakjes' + (fout === 'klopt-niet' ? ' codevakjes--fout' : '') + (schud ? ' schud' : '')}
            role="group"
            aria-labelledby="codelbl"
            aria-describedby="codestatus"
            tabIndex={0}
            onKeyDown={opToets}
          >
            {[0, 1, 2, 3].map((i) => (
              <span class={'codevakje' + (i === code.length && !fout ? ' codevakje--actief' : '')} aria-hidden="true">
                {i < code.length ? '•' : ''}
              </span>
            ))}
          </div>
          <span id="codestatus" class="visueel-verborgen" aria-live="polite">
            {code.length} van 4 cijfers
          </span>
        </div>

        {foutTekst && (
          <div class="loginfout" role="alert">
            <Ico d="fout" style="margin-top:2px" />
            <span>{foutTekst}</span>
          </div>
        )}

        <div class="toetsen" role="group" aria-label="Cijfers">
          {CIJFERS.map((c) => (
            <button type="button" class="toets" onClick={() => typ(c)}>
              {c}
            </button>
          ))}
          <button type="button" class="toets toets--zacht" aria-label="Alles wissen" onClick={wis}>
            Wis
          </button>
          <button type="button" class="toets" onClick={() => typ('0')}>
            0
          </button>
          <button type="button" class="toets toets--zacht" aria-label="Laatste cijfer weg" onClick={terug}>
            ⌫
          </button>
        </div>

        <button type="submit" class="knop-hoofd" disabled={bezig}>
          {bezig ? 'Even geduld…' : 'Toon mijn taken'}
          {!bezig && <Ico d="pijlRechts" />}
        </button>
      </form>

      <p style="margin:0;text-align:center;font-size:15px;color:var(--tekst-zacht)">Code vergeten? Vraag het aan je begeleider.</p>
    </main>
  );
}

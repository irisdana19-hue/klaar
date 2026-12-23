// "Per vak" (alleen coach): wat komt eraan in de komende 3 weken, per vak, en voor welke leerlingen.
// Bedoeld om extra materiaal klaar te leggen.
import { useEffect, useState } from 'preact/hooks';
import { DAGNAMEN_KORT, weekdag, type Dag } from '../../shared/datum';
import { GeenNetwerk, haalPerVak, NietAangemeld, type PerVakAntwoord, type PerVakOpdracht, type Sessie } from '../api';
import { VakChip } from '../components/TaakKaart';
import { Ico } from '../icons';
import { navigeer } from '../router';
import { TYPE_LABEL, kortDatum } from '../tekst';

const dagKort = (d: Dag) => `${DAGNAMEN_KORT[weekdag(d)]} ${kortDatum(d)}`;
type Filter = 'focus' | 'alles';

function Link({ pad, children, cls }: { pad: string; children: preact.ComponentChildren; cls?: string }) {
  return (
    <a
      href={pad}
      class={cls}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigeer(pad);
      }}
    >
      {children}
    </a>
  );
}

function Opdracht({ o, filter }: { o: PerVakOpdracht; filter: Filter }) {
  const wie = filter === 'focus' ? o.leerlingen.filter((l) => l.focus) : o.leerlingen;
  const hulp = wie.filter((l) => l.hulp).length;
  return (
    <li class="pervak-opdracht">
      <div class="fiche-items__kop">
        <span class="fiche-items__datum">{dagKort(o.datum)}</span>
        <span class="fiche-items__type">{TYPE_LABEL[o.type]}</span>
      </div>
      <strong class="fiche-items__titel">{o.titel}</strong>
      {o.beschrijving && (
        <details class="fiche-items__uitleg">
          <summary>Uitleg van de leerkracht</summary>
          <p>{o.beschrijving}</p>
        </details>
      )}
      <p class="pervak-opdracht__aantal">
        {wie.length} {wie.length === 1 ? 'leerling' : 'leerlingen'}
        {hulp > 0 && <span class="pil pil--hulp">{hulp} vroeg hulp</span>}
      </p>
      <ul class="pervak-leerlingen" aria-label={`Leerlingen voor ${o.titel}`}>
        {wie.map((l) => (
          <li>
            <Link pad={`/coach/leerling/${encodeURIComponent(l.id)}`} cls="naam-link">
              {l.naam}
            </Link>
            {l.hulp && <span class="pil pil--hulp">Hulp</span>}
            {l.momenten && (
              <span class={`pil ${l.momenten.klaar === l.momenten.totaal ? 'pil--ok' : 'pil--grijs'}`}>
                Studeren {l.momenten.klaar}/{l.momenten.totaal}
              </span>
            )}
            {!l.momenten && l.status === 'klaar' && <span class="pil pil--ok">Klaar</span>}
          </li>
        ))}
      </ul>
    </li>
  );
}

export function CoachVakken({ sessie, opAfmelden }: { sessie: Sessie; opAfmelden: () => void }) {
  const [data, setData] = useState<PerVakAntwoord | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('focus');

  useEffect(() => {
    document.title = 'Per vak · Coach';
    scrollTo(0, 0);
    let weg = false;
    haalPerVak()
      .then((d) => !weg && setData(d))
      .catch((e) => {
        if (e instanceof NietAangemeld) return opAfmelden();
        if (!weg) setFout(e instanceof GeenNetwerk ? 'Geen internet. Probeer het straks opnieuw.' : 'Deze pagina kon niet geladen worden.');
      });
    return () => {
      weg = true;
    };
  }, []);

  const groepen = (data?.groepen ?? [])
    .map((g) => ({ ...g, opdrachten: filter === 'focus' ? g.opdrachten.filter((o) => o.leerlingen.some((l) => l.focus)) : g.opdrachten }))
    .filter((g) => g.opdrachten.length);
  const klassen = data?.coach.groepen;

  return (
    <>
      <header class="balkkop">
        <div class="balkkop__binnen">
          <Link pad="/coach" cls="knop-export knop-export--link">
            <Ico d="vorige" />
            Overzicht
          </Link>
          <div style="display:flex;align-items:center;gap:12px">
            <span class="fiche__wie">{sessie.voornaam} · Coach</span>
            <button type="button" class="knop-export" onClick={opAfmelden} aria-label="Afmelden">
              <Ico d="afmelden" />
              <span class="fiche__afmelden" aria-hidden="true">
                Afmelden
              </span>
            </button>
          </div>
        </div>
      </header>
      <main class="fiche">
        <div class="fiche__titel">
          <h1>Per vak</h1>
          <p class="fiche__meta">
            {data ? `Wat komt eraan van ${kortDatum(data.vandaag)} t.e.m. ${kortDatum(data.tot)}` : 'Wat komt eraan in de komende 3 weken'}
            {klassen && klassen.length > 0 && ` · ${klassen.join(', ')}`}
          </p>
          <p class="fiche__klein">Zo zie je waarvoor je materiaal kan klaarleggen, en voor wie. Klik op een naam voor de fiche.</p>
        </div>

        <div class="filters" role="group" aria-label="Welke vakken">
          <button type="button" class="filter" aria-pressed={filter === 'focus'} onClick={() => setFilter('focus')}>
            Focusvakken
          </button>
          <button type="button" class="filter" aria-pressed={filter === 'alles'} onClick={() => setFilter('alles')}>
            Alle vakken
          </button>
        </div>

        {!data && (
          <p class="laden" role="status">
            {fout ?? 'Even alle agenda’s nakijken… (dit kan enkele seconden duren)'}
          </p>
        )}
        {data && data.zonderAgenda > 0 && (
          <p class="melding melding--oranje" style="color:var(--tekst)">
            {data.zonderAgenda === 1
              ? '1 leerling heeft nog geen gekoppelde agenda: die staat hier niet bij.'
              : `${data.zonderAgenda} leerlingen hebben nog geen gekoppelde agenda: die staan hier niet bij.`}
          </p>
        )}
        {data && !groepen.length && (
          <p class="fiche-kaart fiche__leeg">
            {filter === 'focus' && data.groepen.length
              ? 'Niets in de focusvakken de komende 3 weken. Kijk bij « Alle vakken ».'
              : 'Er staat de komende 3 weken niets in de Smartschool-agenda’s.'}
          </p>
        )}
        {groepen.map((g) => {
          const n = new Set(g.opdrachten.flatMap((o) => (filter === 'focus' ? o.leerlingen.filter((l) => l.focus) : o.leerlingen).map((l) => l.id))).size;
          return (
            <section class="fiche-kaart" aria-label={g.vak}>
              <div class="fiche-kaart__kop">
                <h2 style="display:flex;align-items:center;gap:10px">
                  <VakChip vak={g.vak} />
                </h2>
                <span class="fiche__klein">
                  {g.opdrachten.length} {g.opdrachten.length === 1 ? 'opdracht' : 'opdrachten'} · {n} {n === 1 ? 'leerling' : 'leerlingen'}
                </span>
              </div>
              <ul class="pervak-lijst">
                {g.opdrachten.map((o) => (
                  <Opdracht o={o} filter={filter} />
                ))}
              </ul>
            </section>
          );
        })}
      </main>
    </>
  );
}

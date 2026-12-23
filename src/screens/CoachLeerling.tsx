// Fiche van één leerling (alleen coach): focusvakken, opvolging per vak, opdrachten per vak, semester 1.
import { useEffect, useState } from 'preact/hooks';
import { DAGNAMEN_KORT, MAANDEN_KORT, dagNummer, maandIndex, plusDagen, weekdag, type Dag } from '../../shared/datum';
import {
  bewaarFocus,
  GeenNetwerk,
  haalFiche,
  NietAangemeld,
  ServerFout,
  type Cijfers,
  type Fiche,
  type FicheItem,
  type Kleur,
  type KoppelStaat,
  type Sessie,
} from '../api';
import { VAKKLEUREN } from '../../shared/vakken';
import { VakChip } from '../components/TaakKaart';
import { NotitiesKaart, PuntenKaart, RapportKaart } from './CoachPunten';
import { Ico } from '../icons';
import { navigeer } from '../router';
import { TYPE_LABEL, bijlesTekst, kortDatum, tijdstipTekst } from '../tekst';

/** "di 14 jan" */
const dagKort = (d: Dag) => `${DAGNAMEN_KORT[weekdag(d)]} ${kortDatum(d)}`;
/** "4–10 jan" of "28 dec–3 jan" */
function weekKort(maandag: Dag): string {
  const zondag = plusDagen(maandag, 6);
  const m1 = maandIndex(maandag);
  const m2 = maandIndex(zondag);
  return `${dagNummer(maandag)}${m1 !== m2 ? ' ' + MAANDEN_KORT[m1] : ''}–${dagNummer(zondag)} ${MAANDEN_KORT[m2]}`;
}

export const KLEUR_TEKST: Record<Kleur, string> = {
  groen: 'volgt de planning',
  oranje: 'volgt de planning deels',
  rood: 'loopt achter',
  grijs: 'nog niets te meten',
};

const KOPPEL_TEKST: Record<KoppelStaat, string> = {
  gekoppeld: 'Agenda gekoppeld',
  ontbreekt: 'Agenda-link ontbreekt',
  'werkt-niet': 'Agenda-link werkt niet meer',
};

function Verhouding({ goed, van }: { goed: number; van: number }) {
  if (!van) return <span class="niets">—</span>;
  return (
    <span class="num">
      <b>{goed}</b>/{van}
    </span>
  );
}

function WeekVak({ c, label }: { c: Cijfers & { kleur: Kleur }; label: string }) {
  return (
    <span class={`stip-cel stip-cel--${c.kleur}`}>
      {c.gepland ? `${c.volgensPlanning}/${c.gepland}` : '—'}
      <span class="visueel-verborgen">
        {' '}
        {label}: {c.gepland ? `${c.volgensPlanning} van ${c.gepland} op de geplande dag klaar, ` : ''}
        {KLEUR_TEKST[c.kleur]}
      </span>
    </span>
  );
}

function StatusPil({ i }: { i: FicheItem }) {
  const p = 'font-size:14px;padding:3px 10px';
  const uit = [];
  if (i.teLaat)
    uit.push(
      <span class="pil pil--laat" style={p}>
        Niet klaar op tijd
      </span>,
    );
  else if (i.status === 'klaar')
    uit.push(
      <span class="pil pil--ok" style={p}>
        Klaar{i.klaarOp ? ` · ${dagKort(i.klaarOp)}` : ''}
      </span>,
    );
  else if (i.status === 'bezig')
    uit.push(
      <span class="pil pil--hulp" style={p}>
        Bezig
      </span>,
    );
  else if (i.status === 'todo')
    uit.push(
      <span class="pil pil--grijs" style={p}>
        Te doen
      </span>,
    );
  if (i.momenten)
    uit.push(
      <span class="pil pil--grijs" style={p}>
        Studeren: {i.momenten.klaar}/{i.momenten.totaal} klaar
      </span>,
    );
  if (i.hulp)
    uit.push(
      <span class="pil pil--hulp" style={p}>
        Hulp gevraagd
      </span>,
    );
  return <>{uit}</>;
}

function ItemLijst({ items, leeg }: { items: FicheItem[]; leeg: string }) {
  if (!items.length) return <p class="fiche__leeg">{leeg}</p>;
  return (
    <ul class="fiche-items">
      {items.map((i) => (
        <li>
          <div class="fiche-items__kop">
            <span class="fiche-items__datum">{dagKort(i.datum)}</span>
            <span class="fiche-items__type">{TYPE_LABEL[i.type]}</span>
          </div>
          <strong class="fiche-items__titel">{i.titel}</strong>
          <div class="fiche-items__pillen">
            <StatusPil i={i} />
          </div>
          {i.beschrijving && (
            <details class="fiche-items__uitleg">
              <summary>Uitleg van de leerkracht</summary>
              <p>{i.beschrijving}</p>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function VakBlok({ vak, f, start }: { vak: string; f: Fiche; start: Dag }) {
  const v = f.perVak[vak] ?? { binnenkort: [], gehad: [] };
  const voorOpvolging = f.vandaag < start;
  return (
    <section class="fiche-blok" aria-label={vak}>
      <h3 class="fiche-blok__titel">
        <VakChip vak={vak} />
      </h3>
      <div class="fiche-blok__kolommen">
        <div>
          <h4>Binnenkort (3 weken)</h4>
          <ItemLijst items={v.binnenkort} leeg="Niets gepland in Smartschool." />
        </div>
        <div>
          <h4>Gehad sinds {kortDatum(start)}</h4>
          <ItemLijst items={v.gehad} leeg={voorOpvolging ? `De opvolging start op ${kortDatum(start)}.` : 'Nog niets.'} />
        </div>
      </div>
    </section>
  );
}

function FocusKiezer({ f, opBewaard, opAnnuleer }: { f: Fiche; opBewaard: (vakken: string[]) => void; opAnnuleer: () => void }) {
  const [keuze, setKeuze] = useState<string[]>(f.focus.gekozen ? f.focus.vakken : []);
  // Vakken uit haar agenda eerst; daarna altijd de vaste lijst (ook zonder gekoppelde agenda).
  const uitAgenda = f.vakken;
  const vast = [...Object.keys(VAKKLEUREN), ...keuze].filter((v, i, a) => !uitAgenda.includes(v) && a.indexOf(v) === i);
  const groepen: [string, string[]][] = uitAgenda.length
    ? [
        [`In de agenda van ${f.leerling.voornaam}`, uitAgenda],
        ['Andere vakken', vast],
      ]
    : [[`${f.leerling.voornaam} heeft nog geen vakken in de agenda (nog niet gekoppeld?). Kies uit de lijst:`, vast]];
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string | null>(null);
  const bewaar = async (vakken: string[]) => {
    setBezig(true);
    setFout(null);
    try {
      await bewaarFocus(f.leerling.id, vakken);
      opBewaard(vakken);
    } catch (e) {
      setFout(e instanceof GeenNetwerk ? 'Geen internet. Probeer het opnieuw.' : 'Bewaren lukte niet. Probeer het opnieuw.');
      setBezig(false);
    }
  };
  return (
    <form
      class="focus-kiezer"
      onSubmit={(e) => {
        e.preventDefault();
        void bewaar(keuze);
      }}
    >
      <fieldset>
        <legend>Kies maximum 3 vakken (bespreek ze met {f.leerling.voornaam})</legend>
        {groepen.map(([titel, lijst]) => (
          <div class="focus-kiezer__groep">
            {titel && <p class="focus-kiezer__titel">{titel}</p>}
            <div class="focus-kiezer__lijst">
              {lijst.map((v) => {
                const aan = keuze.includes(v);
                return (
                  <label class={`focus-kiezer__optie${aan ? ' is-aan' : ''}`}>
                    <input
                      type="checkbox"
                      checked={aan}
                      disabled={!aan && keuze.length >= 3}
                      onChange={() => setKeuze(aan ? keuze.filter((x) => x !== v) : [...keuze, v])}
                    />
                    {v}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        <p class="fiche__klein" aria-live="polite">
          {keuze.length}/3 gekozen
        </p>
      </fieldset>
      {fout && (
        <p class="melding melding--rood" role="alert">
          {fout}
        </p>
      )}
      <div class="focus-kiezer__knoppen">
        <button type="submit" class="knop-klein" disabled={bezig || !keuze.length}>
          {bezig ? 'Even bewaren…' : 'Bewaren'}
        </button>
        <button type="button" class="knop-export" onClick={opAnnuleer} disabled={bezig}>
          Annuleren
        </button>
        {f.focus.gekozen && (
          <button type="button" class="knop-tekst" onClick={() => void bewaar([])} disabled={bezig}>
            Terug naar het voorstel van de app
          </button>
        )}
      </div>
    </form>
  );
}

export function CoachLeerling({ id, sessie, opAfmelden }: { id: string; sessie: Sessie; opAfmelden: () => void }) {
  const [f, setF] = useState<Fiche | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [kiezen, setKiezen] = useState(false);
  const [herlaad, setHerlaad] = useState(0);

  useEffect(() => {
    let weg = false;
    setFout(null);
    haalFiche(id)
      .then((d) => {
        if (weg) return;
        setF(d);
        document.title = `${d.leerling.naam} · Coach`;
      })
      .catch((e) => {
        if (e instanceof NietAangemeld) return opAfmelden();
        if (weg) return;
        setFout(
          e instanceof ServerFout && e.status === 404
            ? 'Deze leerling vind je niet in jouw klas.'
            : e instanceof GeenNetwerk
              ? 'Geen internet. Probeer het straks opnieuw.'
              : 'De fiche kon niet geladen worden.',
        );
      });
    return () => {
      weg = true;
    };
  }, [id, herlaad]);

  useEffect(() => {
    document.title = 'Leerling · Coach';
    scrollTo(0, 0);
  }, [id]);

  const terug = (
    <a
      href="/coach"
      class="knop-export knop-export--link"
      onClick={(e) => {
        e.preventDefault();
        navigeer('/coach');
      }}
    >
      <Ico d="vorige" />
      Overzicht
    </a>
  );

  const kop = (
    <header class="balkkop">
      <div class="balkkop__binnen">
        {terug}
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
  );

  if (!f) {
    return (
      <>
        {kop}
        <main class="fiche">
          <p class="laden" role="status">
            {fout ?? 'De fiche wordt geladen…'}
          </p>
        </main>
      </>
    );
  }

  const l = f.leerling;
  const start = f.opvolgingStart;
  const focus = f.focus.vakken;
  const anderen = f.vakken.filter((v) => !focus.includes(v) && f.perVak[v]);
  const opvolgVakken = focus.length ? focus : f.vakken.slice(0, 3);
  // Weken vóór de start van de opvolging tonen we niet (daar is niets te meten).
  const alleWeken = f.opvolging[opvolgVakken[0]]?.weken.map((w) => w.maandag) ?? [];
  const eersteWeek = alleWeken.findIndex((m) => plusDagen(m, 6) >= start);
  const vanaf = eersteWeek < 0 ? alleWeken.length : eersteWeek;
  const weken = alleWeken.slice(vanaf);
  const sem = f.semester1;
  const semVakken = [...sem.vakken].sort((a, b) => Number(focus.includes(b.vak)) - Number(focus.includes(a.vak)));

  return (
    <>
      {kop}
      <main class="fiche">
        <div class="fiche__titel">
          <h1>{l.naam}</h1>
          <p class="fiche__meta">
            {[l.klas, l.groep].filter(Boolean).join(' · ')}
            {(l.klas || l.groep) && ' · '}
            <span class={`agenda-pil agenda-pil--${l.koppeling}`}>{KOPPEL_TEKST[l.koppeling]}</span>
            {l.bijles && <> · Volgende bijles: {bijlesTekst(l.bijles, f.vandaag)}</>}
          </p>
          {l.opgehaald && <p class="fiche__klein">Bijgewerkt {tijdstipTekst(l.opgehaald, f.vandaag)} uit Smartschool</p>}
        </div>
        {fout && (
          <p class="melding melding--rood" role="alert">
            {fout}
          </p>
        )}

        {/* ---------- Focusvakken ---------- */}
        <section class="fiche-kaart" aria-labelledby="focus-titel">
          <div class="fiche-kaart__kop">
            <h2 id="focus-titel">Focusvakken</h2>
            {!kiezen && (
              <button type="button" class="knop-klein" onClick={() => setKiezen(true)}>
                {f.focus.gekozen ? 'Wijzigen' : 'Vakken kiezen'}
              </button>
            )}
          </div>
          {kiezen ? (
            <FocusKiezer
              f={f}
              opAnnuleer={() => setKiezen(false)}
              opBewaard={(vakken) => {
                setKiezen(false);
                // Meteen tonen; de herlaadbeurt brengt de opvolging van de nieuwe vakken.
                if (vakken.length)
                  setF({
                    ...f,
                    focus: {
                      vakken,
                      gekozen: true,
                      door: sessie.voornaam,
                      op: new Date().toISOString(),
                    },
                  });
                setHerlaad((x) => x + 1);
              }}
            />
          ) : (
            <>
              <div class="fiche__chips">
                {focus.length ? (
                  focus.map((v) => <VakChip vak={v} />)
                ) : (
                  <span class="fiche__leeg">Nog geen focusvakken. Klik op « Vakken kiezen ».</span>
                )}
              </div>
              {focus.length > 0 && (
                <p class="fiche__klein">
                  {f.focus.gekozen
                    ? `Gekozen${f.focus.door ? ` door ${f.focus.door}` : ''}${f.focus.op ? ` op ${kortDatum(f.focus.op.slice(0, 10))}` : ''}.`
                    : `Voorstel van de app (vakken met de meeste toetsen, taken en hulpvragen). Kies samen met ${l.voornaam} de vakken waarop jullie werken.`}
                </p>
              )}
            </>
          )}
        </section>

        <NotitiesKaart f={f} opNieuw={() => setHerlaad((x) => x + 1)} />

        {/* ---------- Opvolging ---------- */}
        <section class="fiche-kaart" aria-labelledby="opvolging-titel">
          <h2 id="opvolging-titel">Volgt {l.voornaam} de planning?</h2>
          {f.vandaag < start && (
            <p class="melding melding--oranje" style="color:var(--tekst)">
              De opvolging start op {kortDatum(start)}. Vanaf dan zie je hier per week of {l.voornaam} de taken klaar heeft op de geplande
              dag.
            </p>
          )}
          {!opvolgVakken.length && (
            <p class="fiche__leeg">Kies eerst de focusvakken: dan zie je hier per vak of {l.voornaam} de planning volgt.</p>
          )}
          {opvolgVakken.length > 0 && (
            <div class="fiche-scroll" tabIndex={0} role="region" aria-labelledby="opvolging-titel">
              <table class="tabel fiche-tabel">
                <caption class="visueel-verborgen">Opvolging per focusvak, laatste {weken.length} weken</caption>
                <thead>
                  <tr>
                    <th scope="col">Vak</th>
                    {weken.map((w) => (
                      <th scope="col">{weekKort(w)}</th>
                    ))}
                    <th scope="col" class="fiche-tabel__totaal">
                      Volgens planning
                    </th>
                    <th scope="col">Op tijd klaar</th>
                    <th scope="col">Niet begonnen</th>
                    <th scope="col">Hulp</th>
                  </tr>
                </thead>
                <tbody>
                  {opvolgVakken.map((v) => {
                    const o = f.opvolging[v];
                    if (!o) return null;
                    return (
                      <tr>
                        <th scope="row">
                          <VakChip vak={v} />
                        </th>
                        {o.weken.slice(vanaf).map((w) => (
                          <td>
                            <WeekVak c={w} label={`week ${weekKort(w.maandag)}`} />
                          </td>
                        ))}
                        <td class="fiche-tabel__totaal">
                          <Verhouding goed={o.totaal.volgensPlanning} van={o.totaal.gepland} />
                        </td>
                        <td>
                          <Verhouding goed={o.totaal.opTijd} van={o.totaal.deadlineVoorbij} />
                        </td>
                        <td>
                          {o.totaal.nietBegonnen ? (
                            <span class="pil pil--laat">{o.totaal.nietBegonnen}</span>
                          ) : (
                            <span class="niets">0</span>
                          )}
                        </td>
                        <td>{o.totaal.hulp ? <span class="pil pil--hulp">{o.totaal.hulp}</span> : <span class="niets">0</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {opvolgVakken.length > 0 && (
            <div class="legende">
              <span>
                <span class="stip-cel stip-cel--groen">3/3</span> klaar op de geplande dag (80 % of meer)
              </span>
              <span>
                <span class="stip-cel stip-cel--oranje">2/3</span> 50–79 %
              </span>
              <span>
                <span class="stip-cel stip-cel--rood">1/3</span> minder dan 50 %
              </span>
              <span>
                <span class="stip-cel stip-cel--grijs">—</span> niets te meten
              </span>
            </div>
          )}
          <p class="fiche__klein">
            Een leerling die vergeet op « Klaar » te tikken, lijkt achter te lopen. Zie de cijfers als een signaal en bespreek ze samen.
          </p>
        </section>

        <PuntenKaart f={f} focus={focus} opNieuw={() => setHerlaad((x) => x + 1)} />
        <RapportKaart f={f} focus={focus} opNieuw={() => setHerlaad((x) => x + 1)} />

        {/* ---------- Opdrachten per focusvak ---------- */}
        <section class="fiche-kaart" aria-labelledby="opdrachten-titel">
          <h2 id="opdrachten-titel">Opdrachten en toetsen</h2>
          {!focus.length && !anderen.length && (
            <p class="fiche__leeg">
              Er staan nog geen opdrachten of toetsen in de Smartschool-agenda van {l.voornaam}
              {l.koppeling === 'gekoppeld' ? ' (van vandaag tot de komende weken).' : ': de agenda is nog niet gekoppeld.'}
            </p>
          )}
          {focus.map((v) => (
            <VakBlok vak={v} f={f} start={start} />
          ))}
          {anderen.length > 0 && (
            <details class="fiche-meer">
              <summary>Andere vakken ({anderen.length})</summary>
              {anderen.map((v) => (
                <VakBlok vak={v} f={f} start={start} />
              ))}
            </details>
          )}
        </section>

        {/* ---------- Semester 1 ---------- */}
        <section class="fiche-kaart" aria-labelledby="semester-titel">
          <h2 id="semester-titel">Samenvatting semester 1</h2>
          {semVakken.length ? (
            <>
              <p class="fiche__klein">
                Uit Smartschool
                {sem.vanaf ? `, vanaf ${kortDatum(sem.vanaf)}` : ''}: wat {l.voornaam} kreeg per vak. Vinkjes zijn er voor deze periode
                niet.
              </p>
              <ul class="semester">
                {semVakken.map((s) => {
                  const delen = [
                    s.taken && `${s.taken} ${s.taken === 1 ? 'taak' : 'taken'}`,
                    s.kleineToetsen && `${s.kleineToetsen} kleine ${s.kleineToetsen === 1 ? 'toets' : 'toetsen'}`,
                    s.groteToetsen && `${s.groteToetsen} grote ${s.groteToetsen === 1 ? 'toets' : 'toetsen'}`,
                    s.examens && `${s.examens} ${s.examens === 1 ? 'examen' : 'examens'}`,
                  ].filter(Boolean);
                  return (
                    <li>
                      <details>
                        <summary>
                          <VakChip vak={s.vak} />
                          <span>{delen.join(' · ') || 'alleen meebrengen'}</span>
                        </summary>
                        <ul class="semester__onderwerpen">
                          {s.onderwerpen.map((o) => (
                            <li>
                              <span class="fiche-items__datum">{dagKort(o.datum)}</span>
                              <span class="fiche-items__type">{TYPE_LABEL[o.type]}</span>
                              <span>{o.titel}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p class="fiche__leeg">
              Smartschool stuurde geen opdrachten van semester 1 mee (sommige agenda's tonen alleen wat nog komt). Vanaf nu bewaart de app
              alles, zodat de geschiedenis wel opgebouwd wordt.
            </p>
          )}
        </section>
      </main>
    </>
  );
}

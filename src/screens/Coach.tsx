import { useEffect, useState } from 'preact/hooks';
import { DAGNAMEN_KORT, MAANDEN, MAANDEN_KORT, dagInBrussel, dagNummer, maandIndex, maandagVan, plusDagen, type Dag } from '../../shared/datum';
import {
  downloadCsv, GeenNetwerk, haalCoach, NietAangemeld, wisKoppelingVan,
  type CoachAntwoord, type CoachDag, type CoachRij, type KoppelStaat, type Sessie,
} from '../api';
import { useMedia } from '../hooks';
import { Ico } from '../icons';
import { navigeer } from '../router';
import { tijdstipTekst } from '../tekst';
import { KLEUR_TEKST } from './CoachLeerling';

const WEEK_SLEUTEL = 'mijn-taken:coach-week';

/** Naam van de leerling: opent de fiche. */
function NaamLink({ r, stijl }: { r: CoachRij; stijl?: string }) {
  const pad = `/coach/leerling/${encodeURIComponent(r.id)}`;
  return (
    <a
      href={pad}
      class="naam-link"
      style={stijl}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigeer(pad);
      }}
    >
      {r.naam}
    </a>
  );
}

/** Focusvakken met hun kleur voor deze week (en een laag punt van de laatste 30 dagen). */
function FocusStippen({ r }: { r: CoachRij }) {
  const laag = r.laagPunt && (
    <span class="pil pil--laat" style="font-size:13px">
      Laag punt: {r.laagPunt.vak} {r.laagPunt.tekst.replace('.', ',')}
    </span>
  );
  if (!r.focus?.length) return <span class="focus-stippen"><span class="focus-stippen__geen">Nog geen focusvakken</span>{laag}</span>;
  return (
    <span class="focus-stippen">
      {laag}
      {r.focus.map((f) => (
        <span class={`focus-stip focus-stip--${f.kleur}`}>
          {f.vak}
          <span class="visueel-verborgen">: {KLEUR_TEKST[f.kleur]}</span>
        </span>
      ))}
    </span>
  );
}

const Hoofd = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "11 t.e.m. 17 januari 2027" */
function weekOptie(maandag: Dag): string {
  const zondag = plusDagen(maandag, 6);
  const m1 = maandIndex(maandag);
  const m2 = maandIndex(zondag);
  return `${dagNummer(maandag)}${m1 !== m2 ? ' ' + MAANDEN[m1] : ''} t.e.m. ${dagNummer(zondag)} ${MAANDEN[m2]} ${zondag.slice(0, 4)}`;
}

/** "Week van 11 t.e.m. 17 jan" */
function weekKort(maandag: Dag): string {
  const zondag = plusDagen(maandag, 6);
  const m1 = maandIndex(maandag);
  const m2 = maandIndex(zondag);
  return `Week van ${dagNummer(maandag)}${m1 !== m2 ? ' ' + MAANDEN_KORT[m1] : ''} t.e.m. ${dagNummer(zondag)} ${MAANDEN_KORT[m2]}`;
}

function DagCel({ d, vandaag }: { d: CoachDag | undefined; vandaag: Dag }) {
  if (!d || !d.gepland) return <span class="niets">—</span>;
  if (d.datum > vandaag) return <span class="gepland">{d.gepland} gepland</span>;
  return (
    <div class="cel">
      <span class="num">
        <b>{d.klaar}</b>/{d.gepland}
      </span>
      {d.teLaat > 0 && <span class="pil pil--laat">{d.teLaat} te laat</span>}
      {d.hulp > 0 && <span class="pil pil--hulp">hulp</span>}
    </div>
  );
}

const KOPPEL_TEKST: Record<KoppelStaat, string> = {
  gekoppeld: 'Gekoppeld',
  ontbreekt: 'Link ontbreekt',
  'werkt-niet': 'Link werkt niet meer',
};

function AgendaPil({ k, klein }: { k: KoppelStaat; klein?: boolean }) {
  return (
    <span class={`agenda-pil agenda-pil--${k}`} style={klein ? '' : 'font-size:14px;padding:4px 10px'}>
      {KOPPEL_TEKST[k]}
    </span>
  );
}

function WeekCel({ r }: { r: CoachRij }) {
  if (r.koppeling === 'ontbreekt') return <span class="niets">—</span>;
  if (r.fout) return <span class="pil pil--laat">Agenda niet bereikbaar</span>;
  const pct = r.totaal.gepland ? Math.round((r.totaal.klaar / r.totaal.gepland) * 100) : 0;
  return (
    <div class="cel">
      <span class="num">
        <b>{r.totaal.klaar}</b>/{r.totaal.gepland}
      </span>
      <span class="minibalk" aria-hidden="true">
        <span style={`width:${pct}%`} />
      </span>
      {r.totaal.teLaat > 0 && <span class="pil pil--laat">{r.totaal.teLaat} te laat</span>}
      {r.totaal.hulp > 0 && <span class="pil pil--hulp">{r.totaal.hulp} hulp</span>}
      {!r.totaal.teLaat && !r.totaal.hulp && <span class="pil pil--ok">op schema</span>}
    </div>
  );
}

export function Coach({ sessie, opAfmelden }: { sessie: Sessie; opAfmelden: () => void }) {
  const huidige = maandagVan(dagInBrussel(new Date()));
  const [start, setStartRuw] = useState<Dag>(() => sessionStorage.getItem(WEEK_SLEUTEL) ?? huidige);
  const setStart = (d: Dag) => {
    sessionStorage.setItem(WEEK_SLEUTEL, d);
    setStartRuw(d);
  };
  const [data, setData] = useState<CoachAntwoord | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [filter, setFilter] = useState<'iedereen' | 'hulp' | 'laat' | 'link'>('iedereen');
  const [export_, setExport] = useState(false);
  const [herlaad, setHerlaad] = useState(0);
  const groot = useMedia('(min-width: 900px)');

  useEffect(() => {
    document.title = 'Coach · Mijn taken';
    let weg = false;
    setFout(null);
    setData(null);
    haalCoach(start)
      .then((d) => !weg && setData(d))
      .catch((e) => {
        if (e instanceof NietAangemeld) return opAfmelden();
        if (!weg) setFout(e instanceof GeenNetwerk ? 'Geen internet. Probeer het straks opnieuw.' : 'Het overzicht kon niet geladen worden.');
      });
    return () => {
      weg = true;
    };
  }, [start, herlaad]);

  const wis = async (r: CoachRij) => {
    const voornaam = r.naam.split(' ')[0];
    const ok = confirm(
      `De agenda-link van ${r.naam} wissen?\n\n${voornaam} moet daarna zelf opnieuw koppelen. De vinkjes blijven bewaard.`
    );
    if (!ok) return;
    try {
      await wisKoppelingVan(r.id);
      setHerlaad((x) => x + 1);
    } catch (e) {
      if (e instanceof NietAangemeld) return opAfmelden();
      setFout('Wissen lukte niet. Probeer het opnieuw.');
    }
  };

  const wisKnop = (r: CoachRij) =>
    r.koppeling !== 'ontbreekt' && (
      <button type="button" class="knop-wis" onClick={() => wis(r)}>
        Koppeling wissen<span class="visueel-verborgen"> van {r.naam}</span>
      </button>
    );

  const zonderLink = !!data && data.kerncijfers.zonderLink > 0 && (
    <div class="melding melding--oranje" role="status" style="flex-direction:row;align-items:center;gap:10px;color:var(--let-op)">
      <Ico d="link" size={24} />
      <span style="color:var(--tekst);font-size:16px">
        <strong>
          {data.kerncijfers.zonderLink === 1 ? '1 leerling' : `${data.kerncijfers.zonderLink} leerlingen`} zonder werkende agenda-link.
        </strong>{' '}
        Ze zien hun taken pas als ze (opnieuw) koppelen.
      </span>
    </div>
  );

  const exporteer = async () => {
    if (!data) return;
    setExport(true);
    try {
      await downloadCsv(start, data.week.iso);
    } catch {
      setFout('Exporteren lukte niet.');
    } finally {
      setExport(false);
    }
  };

  const vandaag = data?.week.vandaag ?? dagInBrussel(new Date());
  const weken = Array.from({ length: 12 }, (_, i) => plusDagen(huidige, (i - 8) * 7)).reverse();
  if (!weken.includes(start)) weken.push(start);
  const kc = data?.kerncijfers;
  const bijgewerkt = data?.opgehaald ? `Bijgewerkt ${tijdstipTekst(data.opgehaald, vandaag).replace(/ (\d\d:\d\d)$/, ' om $1')} uit Smartschool` : '';
  const groepen = data?.coach.groepen;
  const groepTekst = groepen ? (groepen.length ? `Jouw ${groepen.length === 1 ? 'klas' : 'klassen'}: ${groepen.join(', ')}` : 'Je hebt nog geen klas') : '';
  const geenLeerlingen = !!data && data.rijen.length === 0 && (
    <p class="laden" role="status">
      Er zijn (nog) geen leerlingen in jouw {groepen && groepen.length === 1 ? 'klas' : 'klassen'}. Vraag het aan de coördinator.
    </p>
  );
  const status = (fout || !data) && (
    <p class="laden" role="status">
      {fout ?? 'Het overzicht wordt geladen… (dit kan enkele seconden duren)'}
    </p>
  );
  const afmelden = (
    <button type="button" class="knop-export" onClick={opAfmelden}>
      <Ico d="afmelden" />
      Afmelden
    </button>
  );

  // ---------- Computer ----------
  if (groot) {
    const dagen = Array.from({ length: 7 }, (_, i) => plusDagen(start, i));
    const groepsDag = (i: number) => {
      const s = (k: keyof Omit<CoachDag, 'datum'>) => (data?.rijen ?? []).reduce((t, r) => t + (r.dagen[i]?.[k] ?? 0), 0);
      return dagen[i] > vandaag ? `${s('gepland')} gepland` : `${s('klaar')}/${s('gepland')} klaar`;
    };
    return (
      <>
        <header class="balkkop">
          <div class="balkkop__binnen">
            <div class="merk">
              <span class="merk__naam">Naschoolse Begeleiding</span>
              <span class="merk__sub">Antwerpen vzw · Coach</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px">
              <span style="font-size:16px;font-weight:600">{sessie.voornaam} · Coach</span>
              {afmelden}
            </div>
          </div>
        </header>
        <main class="breed">
          <div class="breed__titel" style="align-items:flex-end">
            <div style="display:flex;flex-direction:column;gap:6px">
              <h1 style="font-size:36px">Overzicht van de groep</h1>
              <p style="margin:0;font-size:16px;color:var(--tekst-zacht)">
                {[groepTekst, bijgewerkt].filter(Boolean).join(' · ') || ' '}
              </p>
            </div>
            <div style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">
              <label class="veld" style="font-size:14px">
                Week
                <select class="select" value={start} onChange={(e) => setStart(e.currentTarget.value)}>
                  {weken.map((w) => (
                    <option value={w}>
                      {weekOptie(w)}
                      {w === huidige ? ' (deze week)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <a
                href="/coach/vakken"
                class="knop-export knop-export--link"
                style="min-height:48px;font-size:16px;padding:0 20px"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  navigeer('/coach/vakken');
                }}
              >
                Per vak
              </a>
              <button type="button" class="knop-klein" onClick={exporteer} disabled={!data || export_}>
                <Ico d="download" />
                Exporteren (CSV)
              </button>
            </div>
          </div>
          {status}
          {zonderLink}
          {geenLeerlingen}
          {data && kc && data.rijen.length > 0 && (
            <>
              <section aria-label="Kerncijfers" class="kerncijfers">
                <div class="kc"><span>Leerlingen</span><strong>{kc.leerlingen}</strong></div>
                <div class="kc"><span>Taken gepland</span><strong>{kc.gepland}</strong></div>
                <div class="kc kc--klaar"><span>Klaar</span><strong>{kc.klaar}</strong></div>
                <div class="kc kc--laat"><span>Te laat</span><strong>{kc.teLaat}</strong></div>
                <div class="kc kc--hulp"><span>Hulpvragen</span><strong>{kc.hulp}</strong></div>
              </section>
              <div style="overflow-x:auto">
                <table class="tabel">
                  <caption class="visueel-verborgen">Taken per leerling en per dag, {data.week.label}</caption>
                  <thead>
                    <tr>
                      <th scope="col" style="width:20%">Leerling</th>
                      {dagen.map((d, i) => (
                        <th scope="col" class={d === vandaag ? 'vandaag' : ''}>
                          {Hoofd(DAGNAMEN_KORT[i])} {dagNummer(d)}
                          {d === vandaag ? ' · vandaag' : ''}
                        </th>
                      ))}
                      <th scope="col" style="width:14%">Week</th>
                      <th scope="col" style="width:12%">Agenda</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rijen.map((r) => (
                      <tr>
                        <th scope="row">
                          <div class="wie">
                            <span class="av" aria-hidden="true">{r.initialen}</span>
                            <span style="display:flex;flex-direction:column;gap:4px;min-width:0">
                              <NaamLink r={r} />
                              <FocusStippen r={r} />
                            </span>
                          </div>
                        </th>
                        {dagen.map((d, i) => (
                          <td class={d === vandaag ? 'vandaag' : ''}>
                            <DagCel d={r.dagen[i]} vandaag={vandaag} />
                          </td>
                        ))}
                        <td>
                          <WeekCel r={r} />
                        </td>
                        <td>
                          <div class="cel" style="align-items:flex-start;gap:6px">
                            <AgendaPil k={r.koppeling} klein />
                            {wisKnop(r)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">Groep</th>
                      {dagen.map((_, i) => (
                        <td>{groepsDag(i)}</td>
                      ))}
                      <td>
                        {kc.klaar}/{kc.gepland} klaar · {kc.teLaat} te laat · {kc.hulp} hulp
                      </td>
                      <td>{kc.leerlingen - kc.zonderLink}/{kc.leerlingen} gekoppeld</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p class="legende">
                <span>
                  <b style="color:var(--marine)">2</b>/3 = klaar / gepland
                </span>
                <span class="pil pil--laat">te laat</span>
                <span class="pil pil--hulp">hulp gevraagd</span>
                <span>Leerlingen die aandacht nodig hebben staan bovenaan.</span>
                <span>
                  Focusvakken: <span class="focus-stip focus-stip--groen">volgt de planning</span>{' '}
                  <span class="focus-stip focus-stip--oranje">deels</span> <span class="focus-stip focus-stip--rood">loopt achter</span>
                </span>
                <span>Klik op een naam voor de fiche.</span>
              </p>
            </>
          )}
        </main>
      </>
    );
  }

  // ---------- Mobiel ----------
  const rijen = (data?.rijen ?? []).filter((r) =>
    filter === 'hulp' ? r.totaal.hulp > 0 : filter === 'laat' ? r.totaal.teLaat > 0 : filter === 'link' ? r.koppeling !== 'gekoppeld' : true
  );
  return (
    <main class="week" style="gap:16px">
      <header class="week__kop">
        <div class="merk">
          <span class="merk__naam">Naschoolse Begeleiding</span>
          <span class="merk__sub">Coach</span>
        </div>
        <div style="display:flex;gap:8px">
          <a
            href="/coach/vakken"
            class="knop-export knop-export--link"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              navigeer('/coach/vakken');
            }}
          >
            Per vak
          </a>
          <button type="button" class="knop-export" onClick={exporteer} disabled={!data || export_}>
            <Ico d="download" />
            Export
          </button>
          <button type="button" class="navbtn" aria-label="Afmelden" style="background:var(--wit);border:1px solid var(--lijn-veld)" onClick={opAfmelden}>
            <Ico d="afmelden" />
          </button>
        </div>
      </header>
      <h1 style="margin:0;font-size:28px;font-weight:800;color:var(--marine)">Mijn groep</h1>
      <nav class="weeknav" aria-label="Week kiezen">
        <button type="button" class="navbtn" aria-label="Vorige week" onClick={() => setStart(plusDagen(start, -7))}>
          <Ico d="vorige" />
        </button>
        <span class="weeknav__label" aria-live="polite">
          {weekKort(start)}
        </span>
        <button type="button" class="navbtn" aria-label="Volgende week" onClick={() => setStart(plusDagen(start, 7))}>
          <Ico d="volgende" />
        </button>
      </nav>
      {groepTekst && <p style="margin:0;font-size:15px;font-weight:600;color:var(--marine)">{groepTekst}</p>}
      {bijgewerkt && <p style="margin:0;font-size:15px;color:var(--tekst-zacht)">{bijgewerkt}</p>}
      {geenLeerlingen}
      {status}
      {zonderLink}
      {kc && (
        <div class="kc-mobiel">
          <div class="kc"><span>Klaar</span><strong>{kc.klaar} / {kc.gepland}</strong></div>
          <div class="kc"><span>Leerlingen</span><strong>{kc.leerlingen}</strong></div>
          <div class="kc kc--laat"><span>Te laat</span><strong>{kc.teLaat}</strong></div>
          <div class="kc kc--hulp"><span>Hulpvragen</span><strong>{kc.hulp}</strong></div>
        </div>
      )}
      {data && data.rijen.length > 0 && (
        <>
          <div class="filters" role="group" aria-label="Filter">
            {(
              [
                ['iedereen', 'Iedereen'],
                ['hulp', 'Hulp nodig'],
                ['laat', 'Te laat'],
                ['link', 'Zonder link'],
              ] as const
            ).map(([k, l]) => (
              <button type="button" class="filter" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {l}
              </button>
            ))}
          </div>
          <ul class="lijst">
            {rijen.map((r) => {
              const pct = r.totaal.gepland ? Math.round((r.totaal.klaar / r.totaal.gepland) * 100) : 0;
              return (
                <li>
                  <span class="avatar" aria-hidden="true" style="cursor:default">{r.initialen}</span>
                  <div style="flex:1;display:flex;flex-direction:column;gap:6px;min-width:0">
                    <div style="display:flex;justify-content:space-between;gap:8px">
                      <NaamLink r={r} stijl="font-size:17px" />
                      <span style="font-size:15px;font-weight:700;color:var(--marine)">
                        {r.totaal.klaar}/{r.totaal.gepland}
                        <span class="visueel-verborgen"> klaar</span>
                      </span>
                    </div>
                    <FocusStippen r={r} />
                    <span class="minibalk" style="height:8px" aria-hidden="true">
                      <span style={`width:${pct}%`} />
                    </span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      {r.koppeling !== 'gekoppeld' && <AgendaPil k={r.koppeling} />}
                      {r.fout && r.koppeling === 'gekoppeld' && <span class="pil pil--laat" style="font-size:14px;padding:4px 10px">Agenda niet bereikbaar</span>}
                      {r.totaal.teLaat > 0 && <span class="pil pil--laat" style="font-size:14px;padding:4px 10px">{r.totaal.teLaat} te laat</span>}
                      {r.totaal.hulp > 0 && <span class="pil pil--hulp" style="font-size:14px;padding:4px 10px">Vraagt hulp</span>}
                      {!r.fout && r.koppeling === 'gekoppeld' && !r.totaal.teLaat && !r.totaal.hulp && (
                        <span class="pil pil--ok" style="font-size:14px;padding:4px 10px">Op schema</span>
                      )}
                    </div>
                    {/* Op de telefoon alleen bij een kapotte link (op de computer bij iedereen). */}
                    {r.koppeling === 'werkt-niet' && <div>{wisKnop(r)}</div>}
                  </div>
                </li>
              );
            })}
            {!rijen.length && <li style="justify-content:center;color:var(--tekst-zacht)">Niemand in deze lijst.</li>}
          </ul>
        </>
      )}
    </main>
  );
}

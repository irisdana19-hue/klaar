// Blokken op de fiche van een leerling (coach): punten, rapport en notities.
import { useState } from 'preact/hooks';
import { DAGNAMEN_KORT, weekdag, type Dag } from '../../shared/datum';
import { VAKKLEUREN } from '../../shared/vakken';
import { bewaarCoachPunt, bewaarNotitie, bewaarRapport, wisNotitie, type Fiche, type RapportPeriode } from '../api';
import { getal, PuntInvoer, procent, puntTekst } from '../components/PuntInvoer';
import { VakChip } from '../components/TaakKaart';
import { TYPE_LABEL, kortDatum, tijdstipTekst } from '../tekst';
import { PERIODE_LABEL, TrendPil } from './MijnPunten';

const dagKort = (d: Dag) => `${DAGNAMEN_KORT[weekdag(d)]} ${kortDatum(d)}`;
const PERIODES: RapportPeriode[] = ['kerst', 'pasen', 'juni'];

// ---------- Punten ----------

function VakPunten({ f, vak, opNieuw }: { f: Fiche; vak: string; opNieuw: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const lijst = f.punten.toetsen.filter((t) => t.vak === vak);
  const v = f.punten.perVak[vak];
  return (
    <div class="fiche-blok">
      <div class="fiche-kaart__kop">
        <h3 class="fiche-blok__titel">
          <VakChip vak={vak} />
        </h3>
        {v ? <span class="punt-gemiddelde">Gemiddeld {v.procent} % ({v.aantal})</span> : <span class="fiche__klein">Nog geen punten</span>}
      </div>
      {v && <TrendPil t={v.trend} />}
      {!lijst.length && <p class="fiche__leeg">Nog geen voorbije toetsen of taken in de agenda.</p>}
      <ul class="punt-lijst">
        {lijst.map((t) => {
          const label = `${TYPE_LABEL[t.type]} ${vak}: ${t.titel}`;
          return (
            <li class="punt-rij">
              <div class="punt-rij__info">
                <span class="fiche-items__datum">{dagKort(t.datum)}</span>
                <span class="fiche-items__type">{TYPE_LABEL[t.type]}</span>
                <span>{t.titel}</span>
                {t.punt && <span class="fiche__klein">ingevuld door {t.punt.door === 'leerling' ? f.leerling.voornaam : (t.punt.wie ?? 'een begeleider')}</span>}
              </div>
              {open === t.uid ? (
                <PuntInvoer
                  label={label}
                  begin={t.punt}
                  opAnnuleer={() => setOpen(null)}
                  opBewaar={async (p) => {
                    await bewaarCoachPunt(f.leerling.id, t.uid, p);
                    setOpen(null);
                    opNieuw();
                  }}
                  extra={
                    t.punt && (
                      <button
                        type="button"
                        class="knop-tekst"
                        onClick={async () => {
                          await bewaarCoachPunt(f.leerling.id, t.uid, null).catch(() => {});
                          setOpen(null);
                          opNieuw();
                        }}
                      >
                        Wissen
                      </button>
                    )
                  }
                />
              ) : (
                <div class="punt-rij__punt">
                  {t.punt && <strong class={`punt-score ${procent(t.punt) < 50 ? 'punt-score--laag' : ''}`}>{puntTekst(t.punt)}</strong>}
                  <button type="button" class="knop-tekst" onClick={() => setOpen(t.uid)}>
                    {t.punt ? 'Wijzigen' : 'Punt invullen'}
                    <span class="visueel-verborgen"> {label}</span>
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PuntenKaart({ f, focus, opNieuw }: { f: Fiche; focus: string[]; opNieuw: () => void }) {
  const metToetsen = [...new Set(f.punten.toetsen.map((t) => t.vak))];
  const anderen = metToetsen.filter((v) => !focus.includes(v)).sort((a, b) => a.localeCompare(b, 'nl'));
  return (
    <section class="fiche-kaart" aria-labelledby="punten-titel">
      <h2 id="punten-titel">Punten</h2>
      <p class="fiche__klein">
        {f.leerling.voornaam} kan punten zelf invullen in de app (« Mijn punten »). Je kan ze hier ook invullen, bv. samen met de Smartschool-app.
      </p>
      {focus.map((v) => (
        <VakPunten f={f} vak={v} opNieuw={opNieuw} />
      ))}
      {anderen.length > 0 && (
        <details class="fiche-meer">
          <summary>Andere vakken ({anderen.length})</summary>
          {anderen.map((v) => (
            <VakPunten f={f} vak={v} opNieuw={opNieuw} />
          ))}
        </details>
      )}
    </section>
  );
}

// ---------- Rapport ----------

export function RapportKaart({ f, focus, opNieuw }: { f: Fiche; focus: string[]; opNieuw: () => void }) {
  const r = f.punten.rapport;
  const rijen = [...new Set([...focus, ...r.map((x) => x.vak)])];
  const keuzeVakken = [...new Set([...focus, ...f.vakken, ...Object.keys(VAKKLEUREN)])];
  const [periode, setPeriode] = useState<RapportPeriode>(() => {
    const m = Number(f.vandaag.slice(5, 7));
    return m >= 1 && m <= 3 ? 'kerst' : m >= 4 && m <= 5 ? 'pasen' : m >= 6 && m <= 8 ? 'juni' : 'kerst';
  });
  const [vak, setVak] = useState(keuzeVakken[0] ?? '');
  const [pct, setPct] = useState('');
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);

  const bewaar = async (e: Event) => {
    e.preventDefault();
    const p = getal(pct.replace('%', ''));
    if (p === null || p > 100) return setFout('Vul een percentage in tussen 0 en 100.');
    setFout(null);
    setBezig(true);
    try {
      await bewaarRapport(f.leerling.id, periode, vak, p);
      setPct('');
      opNieuw();
    } catch {
      setFout('Bewaren lukte niet. Probeer het opnieuw.');
    } finally {
      setBezig(false);
    }
  };

  return (
    <section class="fiche-kaart" aria-labelledby="rapport-titel">
      <h2 id="rapport-titel">Rapport</h2>
      {rijen.length > 0 && (
        <div class="fiche-scroll" tabIndex={0} role="region" aria-labelledby="rapport-titel">
          <table class="tabel fiche-tabel">
            <thead>
              <tr>
                <th scope="col">Vak</th>
                {PERIODES.map((p) => (
                  <th scope="col">{PERIODE_LABEL[p]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rijen.map((v) => (
                <tr>
                  <th scope="row">
                    <VakChip vak={v} />
                  </th>
                  {PERIODES.map((p) => {
                    const x = r.find((y) => y.vak === v && y.periode === p);
                    if (!x) return <td><span class="niets">—</span></td>;
                    return (
                      <td>
                        <span class={`num ${x.procent < 50 ? 'punt-score--laag' : ''}`}>
                          <b style={x.procent < 50 ? 'color:inherit' : ''}>{String(x.procent).replace('.', ',')}</b> %
                        </span>{' '}
                        <button
                          type="button"
                          class="knop-tekst"
                          style="font-size:14px"
                          onClick={async () => {
                            if (!confirm(`Rapportpunt ${v} (${PERIODE_LABEL[p]}) wissen?`)) return;
                            await bewaarRapport(f.leerling.id, p, v, null).catch(() => {});
                            opNieuw();
                          }}
                        >
                          Wissen<span class="visueel-verborgen"> {v} {PERIODE_LABEL[p]}</span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form class="rapport-form" onSubmit={bewaar}>
        <label class="veld" style="font-size:14px">
          Rapport
          <select class="select" style="min-width:140px" value={periode} onChange={(e) => setPeriode(e.currentTarget.value as RapportPeriode)}>
            {PERIODES.map((p) => (
              <option value={p}>{PERIODE_LABEL[p]}</option>
            ))}
          </select>
        </label>
        <label class="veld" style="font-size:14px">
          Vak
          <select class="select" style="min-width:200px" value={vak} onChange={(e) => setVak(e.currentTarget.value)}>
            {keuzeVakken.map((v) => (
              <option value={v}>{v}</option>
            ))}
          </select>
        </label>
        <label class="veld" style="font-size:14px">
          Procent
          <input class="inp" style="width:100px;height:48px" inputMode="decimal" value={pct} onInput={(e) => setPct(e.currentTarget.value)} />
        </label>
        <button type="submit" class="knop-klein" disabled={bezig}>
          {bezig ? 'Even…' : 'Bewaren'}
        </button>
      </form>
      {fout && (
        <p class="punt-invoer__fout" role="alert">
          {fout}
        </p>
      )}
      <p class="fiche__klein">Een nieuw punt voor hetzelfde vak en rapport vervangt het oude.</p>
    </section>
  );
}

// ---------- Notities ----------

export function NotitiesKaart({ f, opNieuw }: { f: Fiche; opNieuw: () => void }) {
  const [tekst, setTekst] = useState('');
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);

  const bewaar = async (e: Event) => {
    e.preventDefault();
    if (!tekst.trim()) return setFout('Schrijf eerst iets.');
    setFout(null);
    setBezig(true);
    try {
      await bewaarNotitie(f.leerling.id, tekst);
      setTekst('');
      opNieuw();
    } catch {
      setFout('Bewaren lukte niet. Probeer het opnieuw.');
    } finally {
      setBezig(false);
    }
  };

  return (
    <section class="fiche-kaart" aria-labelledby="notities-titel">
      <h2 id="notities-titel">Notities</h2>
      <p class="fiche__klein">Alle begeleiders kunnen deze notities lezen. {f.leerling.voornaam} ziet ze nooit.</p>
      <form class="notitie-form" onSubmit={bewaar} style="display:flex;flex-direction:column;gap:8px">
        <label class="visueel-verborgen" for="notitie-tekst">
          Nieuwe notitie over {f.leerling.voornaam}
        </label>
        <textarea
          id="notitie-tekst"
          maxLength={2000}
          value={tekst}
          onInput={(e) => setTekst(e.currentTarget.value)}
          placeholder="Bv. Oefenblad breuken meegegeven. Volgende keer: passé composé herhalen."
        />
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button type="submit" class="knop-klein" disabled={bezig}>
            {bezig ? 'Even…' : 'Notitie bewaren'}
          </button>
          {fout && (
            <span class="punt-invoer__fout" role="alert">
              {fout}
            </span>
          )}
        </div>
      </form>
      {f.notities.length > 0 && (
        <ul class="notitie-lijst">
          {f.notities.map((n) => (
            <li>
              <p>{n.tekst}</p>
              <span class="fiche__klein" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
                {n.wie} · {tijdstipTekst(n.op, f.vandaag)}
                {n.eigen && (
                  <button
                    type="button"
                    class="knop-tekst"
                    style="font-size:14px"
                    onClick={async () => {
                      if (!confirm('Deze notitie wissen?')) return;
                      await wisNotitie(f.leerling.id, n.id).catch(() => {});
                      opNieuw();
                    }}
                  >
                    Wissen<span class="visueel-verborgen"> notitie van {tijdstipTekst(n.op, f.vandaag)}</span>
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

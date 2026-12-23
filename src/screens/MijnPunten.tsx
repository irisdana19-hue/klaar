// "Mijn punten" (leerling): punten van toetsen invullen en bekijken, gemiddelde per vak, rapport.
import { useEffect, useState } from 'preact/hooks';
import { DAGNAMEN_KORT, weekdag, type Dag } from '../../shared/datum';
import {
  bewaarMijnPunt, GeenNetwerk, haalMijnPunten, NietAangemeld,
  type MijnPunten as Data, type PuntToets, type RapportPeriode, type Trend,
} from '../api';
import { PuntInvoer, procent, puntTekst } from '../components/PuntInvoer';
import { VakChip } from '../components/TaakKaart';
import { Ico } from '../icons';
import { TYPE_LABEL, kortDatum } from '../tekst';

const dagKort = (d: Dag) => `${DAGNAMEN_KORT[weekdag(d)]} ${kortDatum(d)}`;
export const PERIODE_LABEL: Record<RapportPeriode, string> = { kerst: 'Kerst', pasen: 'Pasen', juni: 'Juni' };
export const TREND_TEKST: Record<Exclude<Trend, null>, string> = { beter: 'Beter dan vroeger', slechter: 'Minder goed dan vroeger', gelijk: 'Ongeveer hetzelfde' };
const TREND_PIJL: Record<Exclude<Trend, null>, string> = { beter: '↑', slechter: '↓', gelijk: '→' };

export function TrendPil({ t }: { t: Trend }) {
  if (!t) return null;
  return (
    <span class={`pil trend trend--${t}`}>
      <span aria-hidden="true">{TREND_PIJL[t]} </span>
      {TREND_TEKST[t]}
    </span>
  );
}

function OpenToets({ t, opKlaar }: { t: PuntToets; opKlaar: () => void }) {
  const label = `${TYPE_LABEL[t.type]} ${t.vak}: ${t.titel}`;
  return (
    <li class="punt-kaart">
      <div class="fiche-items__kop">
        <VakChip vak={t.vak} />
        <span class="fiche-items__datum">{dagKort(t.datum)}</span>
        <span class="fiche-items__type">{TYPE_LABEL[t.type]}</span>
      </div>
      <strong class="fiche-items__titel">{t.titel}</strong>
      <PuntInvoer
        label={label}
        opBewaar={async (p) => {
          await bewaarMijnPunt(t.uid, p);
          opKlaar();
        }}
        extra={
          <button
            type="button"
            class="knop-tekst"
            onClick={async () => {
              await bewaarMijnPunt(t.uid, { geenPunt: true }).catch(() => {});
              opKlaar();
            }}
          >
            Geen punt<span class="visueel-verborgen"> voor {label}</span>
          </button>
        }
      />
    </li>
  );
}

export function MijnPunten({ opTerug, opAfmelden }: { opTerug: () => void; opAfmelden: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [wijzig, setWijzig] = useState<string | null>(null);
  const [herlaad, setHerlaad] = useState(0);

  useEffect(() => {
    document.title = 'Mijn punten · Mijn taken';
    let weg = false;
    haalMijnPunten()
      .then((d) => !weg && setData(d))
      .catch((e) => {
        if (e instanceof NietAangemeld) return opAfmelden();
        if (!weg) setFout(e instanceof GeenNetwerk ? 'Geen internet. Probeer het straks opnieuw.' : 'Je punten konden niet geladen worden.');
      });
    return () => {
      weg = true;
    };
  }, [herlaad]);

  const opnieuw = () => {
    setWijzig(null);
    setHerlaad((x) => x + 1);
  };
  const vakken = data ? Object.keys(data.perVak).sort((a, b) => a.localeCompare(b, 'nl')) : [];
  const rapportVakken = data ? [...new Set(data.rapport.map((r) => r.vak))] : [];

  return (
    <main class="week punten">
      <header class="week__kop">
        <button type="button" class="knop-export" onClick={opTerug}>
          <Ico d="vorige" />
          Mijn week
        </button>
      </header>
      <h1 class="hoi">Mijn punten</h1>
      {!data && (
        <p class="laden" role="status">
          {fout ?? 'Even laden…'}
        </p>
      )}

      {data && data.open.length > 0 && (
        <section class="fiche-kaart" aria-labelledby="open-titel">
          <h2 id="open-titel">Heb je je punt al?</h2>
          <p class="fiche__klein">Vul je punt in als je het kent. Kreeg je geen punt? Tik op « Geen punt ».</p>
          <ul class="punt-lijst">
            {data.open.map((t) => (
              <OpenToets t={t} opKlaar={opnieuw} />
            ))}
          </ul>
        </section>
      )}

      {data && !vakken.length && !data.open.length && (
        <p class="fiche-kaart fiche__leeg">Nog geen punten. Na een toets kan je hier je punt invullen.</p>
      )}

      {data &&
        vakken.map((vak) => {
          const v = data.perVak[vak];
          const lijst = data.punten.filter((p) => p.vak === vak);
          return (
            <section class="fiche-kaart" aria-label={`Punten ${vak}`}>
              <div class="fiche-kaart__kop">
                <h2 style="display:flex">
                  <VakChip vak={vak} />
                </h2>
                <span class="punt-gemiddelde">Gemiddeld {v.procent} %</span>
              </div>
              <TrendPil t={v.trend} />
              <ul class="punt-lijst">
                {lijst.map((p) => {
                  const label = `${TYPE_LABEL[p.type]} ${vak}: ${p.titel}`;
                  return (
                    <li class="punt-rij">
                      <div class="punt-rij__info">
                        <span class="fiche-items__datum">{dagKort(p.datum)}</span>
                        <span>{p.titel}</span>
                        {p.door === 'coach' && <span class="fiche__klein">ingevuld door {p.wie ?? 'je begeleider'}</span>}
                      </div>
                      {wijzig === p.uid ? (
                        <PuntInvoer
                          label={label}
                          begin={p}
                          opAnnuleer={() => setWijzig(null)}
                          opBewaar={async (n) => {
                            await bewaarMijnPunt(p.uid, n);
                            opnieuw();
                          }}
                          extra={
                            <button
                              type="button"
                              class="knop-tekst"
                              onClick={async () => {
                                await bewaarMijnPunt(p.uid, { wis: true }).catch(() => {});
                                opnieuw();
                              }}
                            >
                              Wissen
                            </button>
                          }
                        />
                      ) : (
                        <div class="punt-rij__punt">
                          <strong class={`punt-score ${procent(p) < 50 ? 'punt-score--laag' : ''}`}>{puntTekst(p)}</strong>
                          <button type="button" class="knop-tekst" onClick={() => setWijzig(p.uid)}>
                            Wijzigen<span class="visueel-verborgen"> {label}</span>
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

      {data && rapportVakken.length > 0 && (
        <section class="fiche-kaart" aria-labelledby="rapport-titel">
          <h2 id="rapport-titel">Mijn rapport</h2>
          <div class="fiche-scroll" tabIndex={0} role="region" aria-labelledby="rapport-titel">
            <table class="tabel fiche-tabel">
              <thead>
                <tr>
                  <th scope="col">Vak</th>
                  {(['kerst', 'pasen', 'juni'] as const).map((p) => (
                    <th scope="col">{PERIODE_LABEL[p]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rapportVakken.map((vak) => (
                  <tr>
                    <th scope="row">{vak}</th>
                    {(['kerst', 'pasen', 'juni'] as const).map((p) => {
                      const r = data.rapport.find((x) => x.vak === vak && x.periode === p);
                      return <td>{r ? `${String(r.procent).replace('.', ',')} %` : <span class="niets">—</span>}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}

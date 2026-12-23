import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { DAGNAMEN, dagInBrussel, duur, maandagVan, plusDagen, type Dag } from '../../shared/datum';
import type { Status, Taak, TaakStatus } from '../../shared/types';
import {
  bewaardeWeek, bewaarStatus, GeenNetwerk, haalWeek, NietAangemeld, ServerFout, startWachtrij, wachtrij, wisBewaardeWeken,
  type Sessie, type WeekAntwoord,
} from '../api';
import { TaakKaart, type KaartActies } from '../components/TaakKaart';
import { useMedia } from '../hooks';
import { Ico } from '../icons';
import { bijlesTekst, kortDatum, langeDatum, tijdstipTekst } from '../tekst';
import { Detail } from './Detail';

type Laden = 'laden' | 'ok' | 'geen-netwerk' | 'fout';

export function Week({
  sessie,
  opAfmelden,
  melding,
  opMeldingWeg,
  opKoppelen,
  opPunten,
}: {
  sessie: Sessie;
  opAfmelden: () => void;
  /** Korte melding bovenaan (bv. na het koppelen van de agenda). */
  melding?: string | null;
  opMeldingWeg?: () => void;
  /** nieuw = er is geen link (meer); vervangen = de leerling kiest zelf een nieuwe link. */
  opKoppelen: (modus: 'nieuw' | 'vervangen') => void;
  /** Opent "Mijn punten". */
  opPunten: () => void;
}) {
  const [start, setStart] = useState<Dag>(() => maandagVan(dagInBrussel(new Date())));
  const [data, setData] = useState<WeekAntwoord | null>(() => bewaardeWeek(maandagVan(dagInBrussel(new Date()))));
  const [laden, setLaden] = useState<Laden>('laden');
  const [lokaal, setLokaal] = useState<Record<string, TaakStatus>>({});
  const [net, setNet] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const groot = useMedia('(min-width: 1024px)');

  const laad = useCallback(
    async (s: Dag) => {
      setLaden('laden');
      try {
        const w = await haalWeek(s);
        setData(w);
        setLaden('ok');
      } catch (e) {
        if (e instanceof NietAangemeld) return opAfmelden();
        if (e instanceof ServerFout && e.code === 'geen-koppeling') {
          wisBewaardeWeken();
          return opKoppelen('nieuw');
        }
        setLaden(e instanceof GeenNetwerk ? 'geen-netwerk' : 'fout');
      }
    },
    [opAfmelden, opKoppelen]
  );

  useEffect(() => {
    startWachtrij();
  }, []);

  useEffect(() => {
    setData(bewaardeWeek(start));
    void laad(start);
    document.title = 'Mijn week · Mijn taken';
  }, [start]);

  // Statussen: server + wat nog in de wachtrij zit + wat net getikt werd.
  const status = useMemo(() => {
    const s: Record<string, TaakStatus> = { ...(data?.status ?? {}) };
    for (const w of wachtrij()) if (!s[w.taakId] || s[w.taakId].ts < w.ts) s[w.taakId] = { status: w.status, hulp: w.hulp, ts: w.ts };
    for (const [id, v] of Object.entries(lokaal)) if (!s[id] || s[id].ts <= v.ts) s[id] = v;
    return s;
  }, [data, lokaal]);

  const wijzig = (t: Taak, nieuw: { status?: Status; hulp?: boolean }) => {
    const oud = status[t.id] ?? { status: 'todo' as Status, hulp: false, ts: '' };
    const v: TaakStatus = { status: nieuw.status ?? oud.status, hulp: nieuw.hulp ?? oud.hulp, ts: new Date().toISOString() };
    setLokaal((x) => ({ ...x, [t.id]: v })); // meteen tonen
    if (nieuw.status === 'klaar') setNet(t.id);
    void bewaarStatus({ taakId: t.id, dag: t.dag, status: v.status, hulp: v.hulp, ts: v.ts });
  };

  const acties: KaartActies = {
    opStatus: (t, s) => wijzig(t, { status: s }),
    opHulp: (t) => wijzig(t, { hulp: !status[t.id]?.hulp }),
    opOpen: (t) => setOpen(t.id),
  };

  const vandaag = data?.week.vandaag ?? dagInBrussel(new Date());
  const taken = data && data.week.start === start ? data.taken : [];
  const klaar = taken.filter((t) => status[t.id]?.status === 'klaar').length;
  const minuten = taken.reduce((s, t) => s + t.minuten, 0);
  const isVakantie = !!data?.vakantie?.heleWeek && taken.length === 0;
  const isLeeg = !!data && data.week.start === start && taken.length === 0 && !isVakantie;
  const openTaak = open ? [...taken, ...(data?.buiten ?? [])].find((t) => t.id === open) : null;
  const bijles = data?.volgendeBijles ?? null;

  // ---------- Stukken ----------

  const naam = <span class="visueel-verborgen">Menu van {sessie.voornaam}</span>;
  const avatarMenu = (
    <div style="position:relative">
      <button type="button" class="avatar" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
        <span aria-hidden="true">{data?.leerling.initialen ?? sessie.initialen}</span>
        {naam}
      </button>
      {menu && (
        <div class="menu" role="menu">
          <button type="button" role="menuitem" onClick={opPunten}>
            <Ico d="ster" />
            Mijn punten
          </button>
          <button type="button" role="menuitem" onClick={() => opKoppelen('vervangen')}>
            <Ico d="link" />
            Mijn agenda-link vervangen
          </button>
          <button type="button" role="menuitem" onClick={opAfmelden}>
            <Ico d="afmelden" />
            Afmelden
          </button>
        </div>
      )}
    </div>
  );

  const weekNav = (
    <nav class="weeknav" aria-label="Week kiezen">
      <button type="button" class="navbtn" aria-label="Vorige week" onClick={() => setStart(plusDagen(start, -7))}>
        <Ico d="vorige" />
      </button>
      <span class="weeknav__label" aria-live="polite">
        {data && data.week.start === start ? data.week.label : '…'}
      </span>
      <button type="button" class="navbtn" aria-label="Volgende week" onClick={() => setStart(plusDagen(start, 7))}>
        <Ico d="volgende" />
      </button>
    </nav>
  );

  const linkKapot = laden !== 'geen-netwerk' && data?.koppeling === 'werkt-niet';

  const gelukt = melding && (
    <div class="melding melding--groen" role="status">
      <Ico d="vink" size={26} style="stroke-width:2.4" />
      <span class="tekst">
        <strong>{melding}</strong>
      </span>
      <button type="button" class="melding__sluit" aria-label="Melding sluiten" onClick={opMeldingWeg}>
        <Ico d="sluiten" />
      </button>
    </div>
  );

  const kapot = linkKapot && (
    <div class="melding melding--oranje" role="status">
      <div style="display:flex;gap:10px;align-items:flex-start;color:#8A4006">
        <Ico d="link" size={24} />
        <div style="display:flex;flex-direction:column;gap:4px">
          <strong style="font-size:17px">Je agenda-link werkt niet meer</strong>
          <span style="font-size:15px;line-height:1.4;color:var(--tekst)">
            {data?.bron.opgehaald ? `Je ziet je taken van ${tijdstipTekst(data.bron.opgehaald, vandaag)}. ` : ''}
            Koppel je agenda opnieuw. Vraag hulp aan je begeleider als het niet lukt.
          </span>
        </div>
      </div>
      <button type="button" class="knop-rand" onClick={() => opKoppelen('vervangen')}>
        <Ico d="link" />
        Opnieuw koppelen
      </button>
    </div>
  );

  const offline = !linkKapot && (laden === 'geen-netwerk' || data?.bron.status === 'oud') && data && (
    <div class="melding melding--oranje" role="status">
      <div style="display:flex;gap:10px;align-items:flex-start;color:#8A4006">
        <Ico d="wolkUit" size={24} />
        <div style="display:flex;flex-direction:column;gap:4px">
          <strong style="font-size:17px">{laden === 'geen-netwerk' ? 'Geen internet' : 'Smartschool doet even niet mee'}</strong>
          <span style="font-size:15px;line-height:1.4;color:var(--tekst)">
            Je ziet je taken van {tijdstipTekst(laden === 'geen-netwerk' ? (data as any)._bewaard ?? data.bron.opgehaald : data.bron.opgehaald, vandaag)}. Je vinkjes worden bewaard.
          </span>
        </div>
      </div>
      <button type="button" class="knop-rand" onClick={() => laad(start)}>
        <Ico d="opnieuw" />
        Opnieuw proberen
      </button>
    </div>
  );

  const n = data?.puntenOpen ?? 0;
  const puntVraag = n > 0 && (
    <div class="melding melding--blauw" role="status">
      <Ico d="ster" size={26} />
      <span class="tekst" style="flex:1">
        <strong>{n === 1 ? 'Je had een toets.' : `Je had ${n} toetsen.`} Heb je je punt al?</strong>
      </span>
      <button type="button" class="knop-rand knop-rand--blauw" onClick={opPunten}>
        Punt invullen
      </button>
    </div>
  );

  const druk = data?.druk && taken.length > 0 && (
    <div class="melding melding--rood" role="status">
      <Ico d="ster" size={28} />
      <div style="display:flex;flex-direction:column;gap:2px">
        <strong style="font-size:17px">Drukke week: {data.druk.toetsen} toetsen</strong>
        <span style="font-size:15px;color:var(--tekst)">Begin op tijd. Je kan het!</span>
      </div>
    </div>
  );

  const vakantie = isVakantie && data?.vakantie && (
    <section class="vakantie" aria-labelledby="vaktitel">
      <svg class="vakantie__sneeuw" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10 M9 3.5l3 2.5 3-2.5 M9 20.5l3-2.5 3 2.5" />
      </svg>
      <span style="font-size:14px;font-weight:700;letter-spacing:0.12em;color:#BFE7E4;position:relative">VAKANTIE</span>
      <h2 id="vaktitel" style="position:relative">{data.vakantie.titel}</h2>
      <p style="position:relative">
        {langeDatum(data.vakantie.van).replace(/^\w+ /, '')} t.e.m. {langeDatum(data.vakantie.tot).replace(/^\w+ /, '')}.
        <br />
        Geen bijles. Rust goed uit!
      </p>
      {data.vakantie.terugNaarBijles && (
        <div class="vakantie__terug">
          <Ico d="kalender" />
          <span>
            Terug naar bijles:{' '}
            <strong>
              {langeDatum(data.vakantie.terugNaarBijles.datum)}
              {data.vakantie.terugNaarBijles.tijd ? `, ${data.vakantie.terugNaarBijles.tijd}` : ''}
            </strong>
          </span>
        </div>
      )}
    </section>
  );

  const leeg = isLeeg && data && (
    <section class="leeg">
      <span class="leeg__vink">
        <Ico d="vink" size={48} style="stroke-width:2.4" />
      </span>
      <h2>Geen taken deze week 🎉</h2>
      <p>
        Smartschool is nagekeken om {tijdstipTekst(data.bron.opgehaald, vandaag).replace(/^vandaag /, '')}.
        <br />
        Lees gerust in je leesboek.
      </p>
      {bijles && (
        <div class="leeg__bijles">
          <Ico d="kalender" />
          <span>
            Volgende bijles: <strong>{bijlesTekst(bijles, vandaag)}</strong>
          </span>
        </div>
      )}
    </section>
  );

  const voortgang = (licht: boolean) => (
    <div style="display:flex;flex-direction:column;gap:8px">
      <div
        class="balk"
        role="progressbar"
        aria-label="Klaar deze week"
        aria-valuemin={0}
        aria-valuemax={taken.length}
        aria-valuenow={klaar}
        style={licht ? '' : 'background:#E3E7ED'}
      >
        <div style={`width:${taken.length ? Math.round((klaar / taken.length) * 100) : 0}%;${licht ? '' : 'background:var(--klaar)'}`} />
      </div>
      <span style={licht ? 'font-size:16px;font-weight:700' : 'font-size:20px;font-weight:700'}>
        {klaar} van {taken.length} klaar
      </span>
    </div>
  );

  const laadTekst =
    !data || data.week.start !== start ? (
      <p class="laden" role="status">
        {laden === 'laden'
          ? 'Je taken worden geladen…'
          : laden === 'geen-netwerk'
            ? 'Geen internet. Probeer het straks opnieuw.'
            : 'Smartschool doet even niet mee. Probeer het straks opnieuw.'}
      </p>
    ) : null;

  const detail = openTaak && data && (
    <Detail
      taak={openTaak}
      alle={[...taken, ...data.buiten]}
      status={status}
      vandaag={vandaag}
      bijles={bijles}
      opStatus={(t, s) => wijzig(t, { status: s })}
      opHulp={(t) => wijzig(t, { hulp: !status[t.id]?.hulp })}
      opSluit={() => setOpen(null)}
    />
  );

  const dagen = data && data.week.start === start ? data.dagen : [];

  // ---------- Computer ----------
  if (groot) {
    return (
      <>
        <header class="balkkop">
          <div class="balkkop__binnen">
            <div class="merk">
              <span class="merk__naam">Naschoolse Begeleiding</span>
              <span class="merk__sub">Antwerpen vzw</span>
            </div>
            <div style="display:flex;align-items:center;gap:12px">
              <span style="font-size:16px;font-weight:600">
                {sessie.voornaam}
                {data?.leerling.groep ? ` · ${data.leerling.groep}` : ''}
              </span>
              {avatarMenu}
            </div>
          </div>
        </header>
        <main class="breed">
          <div class="breed__titel">
            <div style="display:flex;flex-direction:column;gap:6px">
              <span class="slogan" style="font-size:14px">LEREN • GROEIEN • VERTROUWEN</span>
              <h1>Hoi {sessie.voornaam}!</h1>
            </div>
            {weekNav}
          </div>
          {gelukt}
          {kapot}
          {offline}
          {druk}
          {puntVraag}
          {laadTekst}
          {vakantie}
          {leeg}
          {taken.length > 0 && (
            <>
              <section aria-label="Samenvatting" class="samen3">
                <div class="blok blok--marine">
                  <span style="font-size:16px;color:#D6E4F5">Deze week studeren</span>
                  <strong style="font-size:36px;letter-spacing:-0.02em">{duur(minuten)}</strong>
                </div>
                <div class="blok">
                  <span style="font-size:16px;color:var(--tekst-zacht)">Voortgang</span>
                  {voortgang(false)}
                </div>
                <div class="blok" style="flex-direction:row;gap:14px;align-items:center">
                  <span style="width:52px;height:52px;border-radius:14px;background:var(--petrol-zacht);color:var(--marine);display:flex;align-items:center;justify-content:center;flex:none">
                    <Ico d="kalender" size={26} />
                  </span>
                  <div style="display:flex;flex-direction:column;gap:2px">
                    <span style="font-size:16px;color:var(--tekst-zacht)">Volgende bijles</span>
                    <strong style="font-size:20px">{bijles ? bijlesTekst(bijles, vandaag) : 'nog niet gepland'}</strong>
                  </div>
                </div>
              </section>
              <div class="weekrooster-scroll">
                <div class="weekrooster">
                  {dagen.map((d, i) => {
                    const v = taken.filter((t) => t.dag === d.datum);
                    const isVandaag = d.datum === vandaag;
                    return (
                      <section class={'kolom' + (isVandaag ? ' kolom--vandaag' : '')} aria-label={`${DAGNAMEN[i]} ${kortDatum(d.datum)}`}>
                        <div class="kolom__kop">
                          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                            <h2>{DAGNAMEN[i]}</h2>
                            {isVandaag && <span class="pil-vandaag" style="font-size:12px;padding:3px 8px">Vandaag</span>}
                          </div>
                          <div style="display:flex;justify-content:space-between;font-size:14px">
                            <span style="color:var(--tekst-zacht)">{kortDatum(d.datum)}</span>
                            <strong class={d.minuten ? '' : d.toetsdag ? 'dag__tijd--toets' : ''} style={d.minuten ? 'color:var(--marine)' : ''}>
                              {d.minuten ? `± ${duur(d.minuten)}` : d.toetsdag ? 'Toetsdag' : ''}
                            </strong>
                          </div>
                        </div>
                        {!v.length && <span style="font-size:14px;color:var(--tekst-uit);padding:4px">Vrij!</span>}
                        {v.map((t) => (
                          <TaakKaart taak={t} st={status[t.id]} net={net === t.id} compact acties={acties} />
                        ))}
                      </section>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </main>
        {detail}
      </>
    );
  }

  // ---------- Mobiel ----------
  return (
    <>
      <main class="week">
        <header class="week__kop">
          <div class="merk">
            <span class="merk__naam">Naschoolse Begeleiding</span>
            <span class="merk__sub">Antwerpen vzw</span>
          </div>
          {avatarMenu}
        </header>
        <h1 class="hoi">Hoi {sessie.voornaam}!</h1>
        {weekNav}
        {gelukt}
        {kapot}
        {offline}
        {druk}
        {puntVraag}
        {laadTekst}
        {vakantie}
        {taken.length > 0 && (
          <section aria-label="Samenvatting" class="samenvatting">
            <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap">
              <span class="samenvatting__zacht">Deze week:</span>
              <span class="samenvatting__groot">{duur(minuten)}</span>
              <span class="samenvatting__zacht">studeren</span>
            </div>
            {voortgang(true)}
            <div class="bijles">
              <span class="bijles__icoon">
                <Ico d="kalender" />
              </span>
              <div style="display:flex;flex-direction:column">
                <span style="font-size:14px;color:#D6E4F5">Volgende bijles</span>
                <strong style="font-size:18px">{bijles ? bijlesTekst(bijles, vandaag) : 'nog niet gepland'}</strong>
              </div>
            </div>
          </section>
        )}
        {leeg}
        {taken.length > 0 &&
          dagen.map((d, i) => {
            const v = taken.filter((t) => t.dag === d.datum);
            const isVandaag = d.datum === vandaag;
            return (
              <section class={'dag' + (isVandaag ? ' dag--vandaag' : '')} aria-labelledby={`dag-${i}`}>
                <div class="dag__kop">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <h2 id={`dag-${i}`}>{DAGNAMEN[i]}</h2>
                    <span class="dag__datum">{kortDatum(d.datum)}</span>
                    {isVandaag && <span class="pil-vandaag">Vandaag</span>}
                  </div>
                  <span class={'dag__tijd' + (!d.minuten && d.toetsdag ? ' dag__tijd--toets' : '')}>
                    {d.minuten ? `± ${duur(d.minuten)}` : d.toetsdag ? 'Toetsdag' : ''}
                  </span>
                </div>
                {!v.length && <span class="vrij">Niets gepland. Vrij!</span>}
                {v.map((t) => (
                  <TaakKaart taak={t} st={status[t.id]} net={net === t.id} acties={acties} />
                ))}
              </section>
            );
          })}
      </main>
      {detail}
    </>
  );
}

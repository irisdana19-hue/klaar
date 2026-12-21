import { useEffect, useRef } from 'preact/hooks';
import { DAGNAMEN_KORT, dagLabel, dagNummer, duur, weekdag, type Dag } from '../../shared/datum';
import type { Status, Taak, TaakStatus } from '../../shared/types';
import { vakKleur } from '../../shared/vakken';
import { VakChip } from '../components/TaakKaart';
import { Ico } from '../icons';
import { STATUS_ICOON, STATUS_LABEL, TYPE_ICOON, TYPE_LABEL, bijlesTekst, isToets } from '../tekst';

const ouderId = (t: Taak) => t.voor?.id ?? t.id.split('#')[0];

const KLEUREN: Record<Status, [string, string]> = { todo: ['#FFFFFF', '#1E4B87'], bezig: ['#FFF4E0', '#B45309'], klaar: ['#E7F5EC', '#1E7B45'] };

interface Props {
  taak: Taak;
  alle: Taak[];
  status: Record<string, TaakStatus>;
  vandaag: Dag;
  bijles: { datum: Dag; tijd: string | null } | null;
  opStatus: (t: Taak, s: Status) => void;
  opHulp: (t: Taak) => void;
  opSluit: () => void;
}

export function Detail({ taak: t, alle, status, vandaag, bijles, opStatus, opHulp, opSluit }: Props) {
  const blad = useRef<HTMLElement>(null);
  const sluitKnop = useRef<HTMLButtonElement>(null);

  // Focus in het blad, Escape sluit, Tab blijft binnen het blad, focus terug bij sluiten.
  useEffect(() => {
    const vorige = document.activeElement as HTMLElement | null;
    sluitKnop.current?.focus();
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const opToets = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        opSluit();
      } else if (e.key === 'Tab' && blad.current) {
        const f = [...blad.current.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])')];
        if (!f.length) return;
        const [eerste, laatste] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === eerste) {
          e.preventDefault();
          laatste.focus();
        } else if (!e.shiftKey && document.activeElement === laatste) {
          e.preventDefault();
          eerste.focus();
        }
      }
    };
    document.addEventListener('keydown', opToets);
    return () => {
      document.removeEventListener('keydown', opToets);
      document.body.style.overflow = scroll;
      vorige?.focus?.();
    };
  }, []);

  const st = status[t.id];
  const huidig: Status = st?.status ?? 'todo';
  const hulp = !!st?.hulp;
  const k = vakKleur(t.vak);
  const typeVanOuder = t.voor?.soort ?? t.soort;

  // Alle delen van dezelfde opdracht (studeermomenten of delen van een werk), zonder de toets zelf.
  const delen = alle.filter((x) => ouderId(x) === ouderId(t) && !isToets(x)).sort((a, b) => a.dag.localeCompare(b.dag));
  const totaal = delen.reduce((s, x) => s + x.minuten, 0);
  const gelijk = delen.length > 1 && delen.every((x) => x.minuten === delen[0].minuten);

  const toets = isToets(t) || t.soort === 'studeren';
  const tegels: [string, string, string][] = toets
    ? [
        ['kalender', `${TYPE_LABEL[typeVanOuder].split(' ').pop()!.replace(/^\w/, (c) => c.toUpperCase())} op`, dagLabel(t.deadline)],
        ['klok', 'Studeren', totaal ? `± ${duur(totaal)}${gelijk ? ` (${delen.length} × ${duur(delen[0].minuten)})` : ''}` : 'Op school'],
      ]
    : t.soort === 'meebrengen'
      ? [
          ['kalender', 'Meebrengen op', dagLabel(t.deadline)],
          ['klok', 'Tijd', 'In je boekentas'],
        ]
      : [
          ['kalender', 'Af tegen', dagLabel(t.deadline)],
          ['klok', 'Tijd', `± ${duur(delen.length > 1 ? totaal : t.minuten)}`],
        ];

  return (
    <div class="blad-achtergrond" onClick={(e) => e.target === e.currentTarget && opSluit()}>
      <section ref={blad} class="blad" role="dialog" aria-modal="true" aria-labelledby="dtitel">
        <span class="greep" aria-hidden="true" />
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <VakChip vak={t.vak} />
            <span class="type" style={`color:${k.kleur};font-weight:700`}>
              <Ico d={TYPE_ICOON[typeVanOuder]} />
              {TYPE_LABEL[typeVanOuder]}
            </span>
          </div>
          <button ref={sluitKnop} type="button" class="sluit" aria-label="Sluiten" onClick={opSluit}>
            <Ico d="sluiten" />
          </button>
        </div>

        <h1 id="dtitel">{t.titel}</h1>

        <div class="tegels">
          {tegels.map(([icoon, label, waarde]) => (
            <div class="tegel">
              <span>
                <Ico d={icoon} size={18} />
                {label}
              </span>
              <strong>{waarde}</strong>
            </div>
          ))}
        </div>

        {t.beschrijving && (
          <div style="display:flex;flex-direction:column;gap:8px">
            <h2>Van je leerkracht</h2>
            <p class="leerkracht">{t.beschrijving}</p>
          </div>
        )}

        {delen.length > 1 && (
          <div style="display:flex;flex-direction:column;gap:10px">
            <h2>Jouw plan</h2>
            <ol class="plan">
              {delen.map((x, i) => {
                const klaar = status[x.id]?.status === 'klaar';
                const deel = x.voor ? `${x.voor.deel}/${x.voor.van}` : `${x.deel ?? i + 1}/${x.van ?? delen.length}`;
                return (
                  <li style={`background:${klaar ? '#F3F6F9' : x.id === t.id ? '#F4F7FB' : '#FFFFFF'}`} aria-current={x.id === t.id ? 'step' : undefined}>
                    <span class="plan__dag">
                      <span>{DAGNAMEN_KORT[weekdag(x.dag)]}</span>
                      <strong>{dagNummer(x.dag)}</strong>
                    </span>
                    <span class="plan__wat">
                      <strong style={`color:${k.kleur}`}>Deel {deel}</strong>
                      <span>{x.voor?.tip ?? x.titel}</span>
                      <span style="font-size:14px;color:var(--tekst-zacht)">± {duur(x.minuten)}</span>
                    </span>
                    <span class={'plan__bol' + (klaar ? ' plan__bol--klaar' : '')} role="img" aria-label={klaar ? 'Klaar' : 'Nog te doen'}>
                      {klaar && <Ico d="vink" size={16} style="stroke-width:3" />}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        <div style="display:flex;flex-direction:column;gap:10px">
          <h2 id="statuslbl">Status</h2>
          <div class="segmenten" role="radiogroup" aria-labelledby="statuslbl">
            {(['todo', 'bezig', 'klaar'] as Status[]).map((s) => (
              <button
                type="button"
                role="radio"
                aria-checked={huidig === s}
                class="seg"
                style={huidig === s ? `background:${KLEUREN[s][0]};color:${KLEUREN[s][1]}` : ''}
                onClick={() => huidig !== s && opStatus(t, s)}
              >
                <Ico d={STATUS_ICOON[s]} size={18} />
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        <button type="button" class={'hulpknop' + (hulp ? ' hulpknop--aan' : '')} aria-pressed={hulp} onClick={() => opHulp(t)}>
          <Ico d="vraag" size={22} />
          {hulp ? 'Hulp gevraagd ✓' : 'Ik heb hulp nodig'}
        </button>
        {hulp && (
          <p role="status" style="margin:-8px 0 0;text-align:center;font-size:15px;color:var(--klaar)">
            {bijles ? `Je begeleider helpt je ${bijlesTekst(bijles, vandaag).replace(/ (\d\d:\d\d)$/, ' om $1')}.` : 'Je begeleider helpt je bij de volgende bijles.'}
          </p>
        )}
      </section>
    </div>
  );
}

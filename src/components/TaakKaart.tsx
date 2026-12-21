import type { Status, Taak, TaakStatus } from '../../shared/types';
import { vakKleur } from '../../shared/vakken';
import { Ico } from '../icons';
import { STATUS_ICOON, STATUS_LABEL, TYPE_ICOON, TYPE_LABEL, VOLGENDE_STATUS, deadlineTekst, tijdTekst, toetsNaam } from '../tekst';

export interface KaartActies {
  opStatus: (t: Taak, nieuw: Status) => void;
  opHulp: (t: Taak) => void;
  opOpen: (t: Taak) => void;
}

export function VakChip({ vak, grijs }: { vak: string; grijs?: boolean }) {
  const k = vakKleur(vak);
  return (
    <span class="chip" style={grijs ? 'background:#E3E7ED;color:#556274' : `background:${k.zacht};color:${k.kleur}`}>
      <span class="chip__stip" />
      {vak}
    </span>
  );
}

export function TaakKaart({ taak: t, st, net, compact, acties }: { taak: Taak; st?: TaakStatus; net?: boolean; compact?: boolean; acties: KaartActies }) {
  const status: Status = st?.status ?? 'todo';
  const klaar = status === 'klaar';
  const hulp = !!st?.hulp;
  const k = vakKleur(t.vak);
  const kleur = klaar ? '#556274' : k.kleur;
  const zacht = klaar ? '#E3E7ED' : k.zacht;
  const rand = t.groot && !klaar ? `2px solid ${k.kleur}` : '1px solid var(--lijn)';
  const typeLabel = TYPE_LABEL[t.soort] + (t.deel && t.van ? ` · ${t.deel}/${t.van}` : '');

  const statusKnop = (
    <button
      type="button"
      class={`st st--${status}${net && klaar ? ' st--net' : ''}`}
      aria-label={`${t.titel}. Status: ${STATUS_LABEL[status]}. Tik om te wijzigen.`}
      onClick={() => acties.opStatus(t, VOLGENDE_STATUS[status])}
    >
      <Ico d={STATUS_ICOON[status]} size={compact ? 18 : undefined} />
      {STATUS_LABEL[status]}
    </button>
  );
  const hulpKnop = (
    <button type="button" class={'hulp' + (hulp ? ' hulp--aan' : '')} aria-pressed={hulp} onClick={() => acties.opHulp(t)}>
      <Ico d="vraag" size={compact ? 16 : 18} />
      {hulp ? 'Hulp gevraagd ✓' : 'Ik heb hulp nodig'}
    </button>
  );
  const titel = (
    <button type="button" class={'titel' + (klaar ? ' titel--klaar' : '')} onClick={() => acties.opOpen(t)} aria-haspopup="dialog">
      {t.titel}
    </button>
  );

  if (compact) {
    return (
      <article class={'kaart' + (klaar ? ' kaart--klaar' : '')} style={`border:${rand}`}>
        <VakChip vak={t.vak} grijs={klaar} />
        <span class="type">
          <Ico d={TYPE_ICOON[t.soort]} size={17} />
          {typeLabel}
        </span>
        {t.voor && (
          <span class="voor" style={`color:${kleur};background:${zacht}`}>
            Voor: {toetsNaam(t)} · {t.voor.deel}/{t.voor.van}
          </span>
        )}
        {titel}
        <span style="font-size:14px;color:var(--tekst-zacht)">{deadlineTekst(t, true)}</span>
        <strong style="font-size:14px">{tijdTekst(t)}</strong>
        {statusKnop}
        {hulpKnop}
      </article>
    );
  }

  return (
    <article class={'kaart' + (klaar ? ' kaart--klaar' : '')} style={`border:${rand}`}>
      <div class="kaart__rij">
        <VakChip vak={t.vak} grijs={klaar} />
        <span class="type">
          <Ico d={TYPE_ICOON[t.soort]} />
          {typeLabel}
        </span>
      </div>
      {t.voor && (
        <div class="voor" style={`color:${kleur};background:${zacht}`}>
          <Ico d="link" size={18} />
          <span style="flex:1">Studeren voor: {toetsNaam(t)}</span>
          <span class="stippen" aria-hidden="true">
            {Array.from({ length: t.voor.van }, (_, i) => (
              <span style={`background:${i < t.voor!.deel ? kleur : 'transparent'}`} />
            ))}
          </span>
          <strong>
            {t.voor.deel}/{t.voor.van}
            <span class="visueel-verborgen"> (deel {t.voor.deel} van {t.voor.van})</span>
          </strong>
        </div>
      )}
      {titel}
      <div class="meta">
        <span>
          <Ico d="kalender" size={18} />
          {deadlineTekst(t)}
        </span>
        <span class="meta__tijd">
          <Ico d="klok" size={18} />
          {tijdTekst(t)}
        </span>
      </div>
      <div class="kaart__acties">
        {statusKnop}
        {hulpKnop}
      </div>
    </article>
  );
}

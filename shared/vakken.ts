// Kleur per vak (tekstkleur + zachte achtergrond).
// De eerste 6 komen uit de gevalideerde maquette; de andere zijn toegevoegd
// en gecontroleerd: kleur op eigen tint ≥ 4,5:1 (WCAG AA).
// Het vak staat er altijd ook in woorden bij: kleur is nooit de enige aanwijzing.

export interface VakKleur {
  kleur: string;
  zacht: string;
}

export const VAKKLEUREN: Record<string, VakKleur> = {
  Wiskunde: { kleur: '#3446C8', zacht: '#EEF0FC' },
  Frans: { kleur: '#B8235A', zacht: '#FCEEF3' },
  Nederlands: { kleur: '#C2410C', zacht: '#FFF1E8' },
  Engels: { kleur: '#6D3FD1', zacht: '#F3EEFC' },
  Chemie: { kleur: '#0B7285', zacht: '#E6F5F7' },
  Geschiedenis: { kleur: '#8A5A12', zacht: '#F8F1E4' },
  Fysica: { kleur: '#1D6FA5', zacht: '#EBF2F7' },
  Biologie: { kleur: '#2A7330', zacht: '#ECF3ED' },
  Aardrijkskunde: { kleur: '#586D10', zacht: '#F1F3EA' },
  'Lichamelijke Opvoeding': { kleur: '#A0229E', zacht: '#F6EBF6' },
  'Artistieke vorming': { kleur: '#9C3D0E', zacht: '#F6EEE9' },
  Duits: { kleur: '#7A4FB5', zacht: '#F3EFF8' },
  Latijn: { kleur: '#6A4E2E', zacht: '#F2EFEC' },
  Godsdienst: { kleur: '#4F6475', zacht: '#EFF1F3' },
  Economie: { kleur: '#00766C', zacht: '#E8F3F2' },
  Informatica: { kleur: '#3D5AA8', zacht: '#EEF0F7' },
  Techniek: { kleur: '#8C4B00', zacht: '#F5EFE8' },
  Muziek: { kleur: '#B0306E', zacht: '#F8ECF2' },
  STEM: { kleur: '#24707F', zacht: '#EBF2F3' },
};

export const ANDER_VAK: VakKleur = { kleur: '#4A5A70', zacht: '#EFF0F2' };

// Andere schrijfwijzen die in Smartschool voorkomen → naam hierboven.
const ALIASSEN: Record<string, string> = {
  wis: 'Wiskunde',
  fr: 'Frans',
  ned: 'Nederlands',
  eng: 'Engels',
  chem: 'Chemie',
  ges: 'Geschiedenis',
  gesch: 'Geschiedenis',
  fys: 'Fysica',
  natuurkunde: 'Fysica',
  bio: 'Biologie',
  aardr: 'Aardrijkskunde',
  lo: 'Lichamelijke Opvoeding',
  lichamelijkeopvoeding: 'Lichamelijke Opvoeding',
  sport: 'Lichamelijke Opvoeding',
  artistiekevorming: 'Artistieke vorming',
  plastischeopvoeding: 'Artistieke vorming',
  beeld: 'Artistieke vorming',
  godsdienst: 'Godsdienst',
  islam: 'Godsdienst',
  katholieke: 'Godsdienst',
  zedenleer: 'Godsdienst',
  levensbeschouwing: 'Godsdienst',
  eco: 'Economie',
  ict: 'Informatica',
  muzikale: 'Muziek',
};

const sleutel = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

/** Zoekt de officiële vaknaam bij een naam uit Smartschool ("Wiskunde 5u", "LO", ...). */
export function vakNaam(ruw: string): string | null {
  const k = sleutel(ruw);
  if (!k) return null;
  for (const naam of Object.keys(VAKKLEUREN)) {
    if (k.startsWith(sleutel(naam))) return naam;
  }
  for (const [alias, naam] of Object.entries(ALIASSEN)) {
    // Korte afkortingen (lo, fr, ...) alleen exact, langere mogen het begin zijn.
    if (k === alias || (alias.length >= 4 && k.startsWith(alias))) return naam;
  }
  return null;
}

export function vakKleur(ruw: string): VakKleur {
  const naam = vakNaam(ruw);
  return (naam && VAKKLEUREN[naam]) || ANDER_VAK;
}

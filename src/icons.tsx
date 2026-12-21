// Iconen uit de maquette (lijn-iconen 24×24). Altijd met een woord erbij: nooit alleen een icoon.
export const PAD = {
  pijlRechts: 'M5 12h14 M13 6l6 6-6 6',
  vorige: 'M15 5l-7 7 7 7',
  volgende: 'M9 5l7 7-7 7',
  fout: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z M12 8v5 M12 16.5v.01',
  kalender: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  klok: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z M12 7v5l3 2',
  vraag: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6 M12 17.5v.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  wolkUit: 'M3 3l18 18 M8 18h9a4 4 0 0 0 1.6-7.7A6 6 0 0 0 9 7.2 M5.5 9.6A4.3 4.3 0 0 0 8 18',
  opnieuw: 'M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7',
  ster: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  sneeuw: 'M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10 M9 3.5l3 2.5 3-2.5 M9 20.5l3-2.5 3 2.5',
  vink: 'M5 12.5l4.5 4.5L19 7.5',
  cirkel: 'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z',
  sluiten: 'M6 6l12 12 M18 6L6 18',
  download: 'M12 4v11 M7 10l5 5 5-5 M5 20h14',
  afmelden: 'M15 4h4v16h-4 M10 8l-4 4 4 4 M6 12h10',
  // types
  taak: 'M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4',
  kleineToets: 'M9 3h6v3H9z M9 4.5H6v16h12v-16h-3 M9 13l2 2 4-4',
  groteToets: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  meebrengen: 'M6 9a6 6 0 0 1 12 0v11H6z M9 9V7a3 3 0 0 1 6 0v2 M9 14h6',
  studeren: 'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z',
} as const;

export type IcoonNaam = keyof typeof PAD;

export function Ico({ d, size, class: klasse, style }: { d: IcoonNaam | string; size?: number; class?: string; style?: string }) {
  const pad = (PAD as Record<string, string>)[d] ?? d;
  const maat = size ? `width:${size}px;height:${size}px;` : '';
  return (
    <svg class={'ico' + (klasse ? ' ' + klasse : '')} viewBox="0 0 24 24" aria-hidden="true" style={maat + (style ?? '')}>
      <path d={pad} />
    </svg>
  );
}

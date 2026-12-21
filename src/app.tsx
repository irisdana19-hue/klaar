import { useEffect, useState } from 'preact/hooks';
import { usePad } from './router';

// Stap 1: tijdelijk startscherm om te controleren dat site en functies werken.
// Vanaf stap 5 komen hier de echte schermen (Login, Mijn week, Coach).
export function App() {
  const pad = usePad();
  const [server, setServer] = useState<'bezig' | 'ok' | 'fout'>('bezig');

  useEffect(() => {
    fetch('/api/ping')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setServer(d?.ok ? 'ok' : 'fout'))
      .catch(() => setServer('fout'));
  }, []);

  return (
    <main class="scherm">
      <div class="merk">
        <span class="merk__naam">Naschoolse Begeleiding</span>
        <span class="merk__sub">Antwerpen vzw</span>
      </div>
      <span class="slogan">LEREN • GROEIEN • VERTROUWEN</span>
      <h1 style="margin:0;font-size:32px;font-weight:800;letter-spacing:-0.02em;color:var(--marine)">
        {pad.startsWith('/coach') ? 'Coach' : 'Welkom!'}
      </h1>
      <p role="status" style="margin:0;font-size:17px;color:var(--tekst-zacht)">
        Server:{' '}
        <strong>{server === 'bezig' ? 'even geduld…' : server === 'ok' ? 'werkt ✓' : 'niet bereikbaar'}</strong>
      </p>
    </main>
  );
}

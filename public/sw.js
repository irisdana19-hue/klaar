// Kleine service worker: houdt de app zelf (HTML, JS, CSS, letters) bij voor als het netwerk wegvalt.
// De API (/api/...) wordt NOOIT bewaard: de app bewaart zelf de laatste week in het toestel.
const CACHE = 'mijn-taken-v1';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  if (e.request.mode === 'navigate') {
    // Pagina's: eerst het netwerk, anders de bewaarde versie.
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const kopie = r.clone();
          caches.open(CACHE).then((c) => c.put('/', kopie));
          return r;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Bestanden met een hash in de naam (/assets/...): eerst de bewaarde versie.
  e.respondWith(
    caches.match(e.request).then(
      (bewaard) =>
        bewaard ||
        fetch(e.request).then((r) => {
          if (r.ok && url.pathname.startsWith('/assets/')) {
            const kopie = r.clone();
            caches.open(CACHE).then((c) => c.put(e.request, kopie));
          }
          return r;
        })
    )
  );
});

// Service worker: cache-first (stale-while-revalidate).
// Risponde subito dalla cache (funziona offline) e aggiorna la cache in background,
// così le modifiche a schede.json o al codice arrivano alla riapertura successiva.
const CACHE = 'schede-palestra-v24';
const FILES = [
  './', 'app.js', 'motore.js', 'style.css', 'schede.json', 'catalogo.json', 'DATI.md', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'
];
// Font e icone stanno fermi per tutta una versione: se ci sono in cache non si richiedono a ogni apertura.
const FISSI = /\.(woff2|png)$/;

// Una sola voce in cache per file: senza "?..." e "#...", e index.html e' la cartella.
function chiave(indirizzo) {
  const u = new URL(indirizzo, self.location);
  u.search = '';
  u.hash = '';
  return u.href.replace(/\/index\.html$/, '/');
}

// Scarica tutti i file saltando la cache HTTP (GitHub Pages ne tiene una di 10 minuti):
// serve sia all'installazione sia al tasto "Aggiorna l'app".
// Prima si scarica tutto, contenuto compreso, poi si scrive: se la rete cade a meta' la cache resta com'era
// (e di una versione nuova non nasce nemmeno il contenitore, da cui l'app legge il proprio numero).
async function scarica() {
  const pronti = await Promise.all(FILES.map(async (f) => {
    const res = await fetch(new Request(f, { cache: 'reload' }));
    if (!res.ok) throw new Error(f + ' ' + res.status);
    return [f, new Response(await res.blob(), res)];
  }));
  const cache = await caches.open(CACHE);
  await Promise.all(pronti.map(([f, res]) => cache.put(f, res)));
}

self.addEventListener('install', (e) => {
  e.waitUntil(scarica().then(() => self.skipWaiting()));
});

// Il tasto "Aggiorna l'app" chiede di rifare il download subito e aspetta la risposta.
self.addEventListener('message', (e) => {
  if (!e.data || e.data.tipo !== 'aggiorna') return;
  const porta = e.ports && e.ports[0];
  e.waitUntil(
    scarica()
      .then(() => { if (porta) porta.postMessage({ ok: true }); })
      .catch(() => { if (porta) porta.postMessage({ ok: false }); })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const k = chiave(req.url);
    const hit = await cache.match(k);
    if (hit && FISSI.test(k)) return hit;
    const rete = fetch(req.url, { cache: 'no-cache' })
      .then((res) => { if (res.ok) cache.put(k, res.clone()); return res; })
      .catch(() => null);
    if (hit) { e.waitUntil(rete); return hit; }
    const res = await rete;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('./')) || Response.error();
    return Response.error();
  })());
});

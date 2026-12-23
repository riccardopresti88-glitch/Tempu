// Manico: si apre anche senza rete.
const CACHE = 'manico-v7';
const BASE = ['./', 'index.html', 'app.js', 'scena.js', 'musica.js', 'suono.js', 'strumenti.js', 'brani.js', 'manifest.json', 'licenze.txt', 'lib/three.js', 'lib/alphatab.js', 'font/barlow-condensed-latin-500-normal.woff2', 'font/barlow-condensed-latin-700-normal.woff2', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const fisso = /\/(lib|font)\//.test(e.request.url), rete = () => fetch(e.request, fisso ? {} : { cache: 'no-cache' }).then(n => { if (n.ok) { const k = n.clone(); caches.open(CACHE).then(c => c.put(e.request, k)); } return n; });
  e.respondWith(fisso ? caches.match(e.request).then(r => r || rete()) : rete().catch(() => caches.match(e.request, { ignoreSearch: true })));
});

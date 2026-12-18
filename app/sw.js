// Forma: si apre anche senza rete. Il modello del corpo (pesante) si scarica una volta sola.
const CACHE = 'forma-v1';
const BASE = ['./', 'index.html', 'app.js', 'misure.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // modello e motore: prima la copia salvata (non cambiano)
  if (url.pathname.includes('/mp/')) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(n => {
      const copia = n.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return n;
    })));
    return;
  }
  // il resto: prima la rete (versione nuova), senza rete la copia
  e.respondWith(fetch(e.request, { cache: 'no-store' }).then(n => {
    const copia = n.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return n;
  }).catch(() => caches.match(e.request)));
});

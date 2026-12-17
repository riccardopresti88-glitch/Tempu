// Tempu: funziona come app installata e si apre anche senza rete (mostra l'ultima previsione)
const CACHE = 'tempu-v2';
const BASE = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// prima la rete (dati sempre freschi), se manca la rete uso l'ultima copia
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, {cache: 'no-store'}).then(r => {
    const copia = r.clone(); const url = new URL(e.request.url); url.search = '';
    caches.open(CACHE).then(c => c.put(url.href, copia)); return r;
  }).catch(() => { const url = new URL(e.request.url); url.search = ''; return caches.match(url.href); }));
});

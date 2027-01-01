// TipsByNexus service worker: aplicația se poate instala pe ecranul telefonului și se actualizează singură.
// Fișierele aplicației: "rețea întâi" (mereu ultima versiune când ești online), cu rezervă din cache când nu e internet.
// Cererile către server (Supabase: login, bilete, bani) nu trec prin cache, niciodată.
const V = 'tbn-4.2.5-202701011029';
const SHELL = ['./', 'index.html', 'config.js', 'web_api.js', 'web_login.js', 'qrcode.js', 'qrcode_UTF8.js', 'manifest.webmanifest', 'iconite/icon-192.png', 'iconite/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tbn-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;           // serverul și alte site-uri: direct, fără cache
  e.respondWith(fetch(r, {cache: 'no-cache'})
    .then(x => { if (x.ok && !u.pathname.endsWith('.pdf')) { const cp = x.clone(); caches.open(V).then(c => c.put(r, cp)); } return x; })
    .catch(() => caches.match(r).then(h => h || caches.match('index.html'))));
});

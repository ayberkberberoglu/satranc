// Çevrimdışı açılış: önce ağ, ağ yoksa önbellek.
const CACHE = 'satranc-v6';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'engine.js', 'themes.js', 'sound.js', 'online.js', 'config.js', 'mqtt.min.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'fonts/fonts.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

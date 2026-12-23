const CACHE = 'webradio-v8';
const HLS = 'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.17/hls.min.js';
const FILES = ['./', 'index.html', 'extras.js', 'more.js', 'icons.js', 'ui.js', 'v7.js', 'v8.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(async c => {
  await c.addAll(FILES.map(f => new Request(f, {cache:'reload'})));
  await c.add(HLS).catch(() => {});
  return self.skipWaiting();
})));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// réseau d'abord, cache si hors ligne ; les flux audio ne passent pas par ici
self.addEventListener('fetch', e => {
  const url = e.request.url.split('?')[0];
  const mine = url === HLS || FILES.some(f => new URL(f, self.location).href === url);
  if (e.request.method !== 'GET' || !mine) return;
  e.respondWith(fetch(e.request.url, {cache:'no-cache'}).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(url, copy)); }
    return r;
  }).catch(() => caches.match(url)));
});

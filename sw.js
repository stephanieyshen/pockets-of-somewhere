const VERSION = 'pockets-v10';
const TILES = 'pockets-tiles';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png',
  './css/style.css', './vendor/fonts/inter-latin.woff2', './vendor/fonts/instrument-serif-latin.woff2', './vendor/leaflet.css', './vendor/leaflet.js', './vendor/xlsx.full.min.js', './vendor/lz-string.min.js',
  './vendor/images/marker-icon.png', './vendor/images/marker-icon-2x.png', './vendor/images/marker-shadow.png', './vendor/images/layers.png', './vendor/images/layers-2x.png',
  './js/app.js', './js/store.js', './js/util.js', './js/idb.js', './js/geo.js', './js/schema.js', './js/editor.js', './js/ui.js', './js/importer.js', './js/locate.js', './js/xlsximg.js', './js/gmaps.js', './js/ai.js', './js/aiimport.js', './js/routes.js', './js/advice.js',
  './js/views/home.js', './js/views/today.js', './js/views/itinerary.js', './js/views/mapview.js', './js/views/places.js', './js/views/tickets.js', './js/views/mood.js', './js/views/importview.js', './js/views/tripview.js', './js/views/checklist.js', './js/views/suggest.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== TILES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) {
    // map tiles: cache first, so an area you have looked at stays visible offline
    if (/tile\.openstreetmap\.org/.test(url.host)) {
      e.respondWith(caches.open(TILES).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const r = await fetch(req);
        if (r.ok) { const copy = r.clone(); c.put(req, copy); }
        return r;
      }).catch(() => fetch(req)));
    }
    return;
  }
  // app files: network first so updates arrive, cache as the fallback for offline use
  e.respondWith(fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});

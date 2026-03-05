/* DragonSpeaker service-worker.js
   Offline cache for a static SPA/PWA.
   - Core assets: precache on install
   - Other same-origin GET requests: stale-while-revalidate
   - Navigations: network-first, fallback to cached index.html
*/
const VERSION = '1.0.0';
const CORE_CACHE = `dragonspeaker-core-${VERSION}`;
const RUNTIME_CACHE = `dragonspeaker-runtime-${VERSION}`;

const CORE_ASSETS = [
  './index.html',
  './css/main.css',
  './js/app.js',
  './data/hsk1.js',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-192-maskable.png',
  './assets/icons/icon-512-maskable.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CORE_CACHE)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      if (key !== CORE_CACHE && key !== RUNTIME_CACHE) return caches.delete(key);
    }));
    await self.clients.claim();
  })());
});

function isCacheableResponse(res) {
  return res && res.status === 200 && (res.type === 'basic' || res.type === 'cors');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const copy = res.clone();
        const cache = await caches.open(RUNTIME_CACHE);
        await cache.put('./index.html', copy);
        return res;
      } catch (e) {
        const cached = await caches.match('./index.html');
        return cached || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req);
    const fetchPromise = fetch(req).then(async (res) => {
      if (isCacheableResponse(res)) {
        const cache = await caches.open(RUNTIME_CACHE);
        cache.put(req, res.clone());
      }
      return res;
    }).catch(() => cached);

    return cached || fetchPromise;
  })());
});

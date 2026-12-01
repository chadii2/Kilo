/* Kilo service worker: makes the app open and work with no connection.
   - App shell (page, scripts, styles): network first, cached copy when offline or slow.
   - Fonts, icons, exercise photos: cached first (they never change).
   - /api/*: never cached. The app keeps your data on the phone and syncs it itself.
   Bump VERSION when you change which files exist. */
const VERSION = 'v1';
const SHELL = 'kilo-shell-' + VERSION;
const STATIC = 'kilo-static-' + VERSION;
const IMG = 'kilo-img-v1';

const SHELL_FILES = [
  '/', '/index.html', '/manifest.webmanifest', '/css/app.css',
  '/vendor/preact-htm.js',
  '/js/app.js', '/js/api.js', '/js/calc.js', '/js/helpers.js', '/js/model.js', '/js/seed.js', '/js/session.js', '/js/store.js', '/js/ui.js',
  '/js/screens/auth.js', '/js/screens/today.js', '/js/screens/program.js', '/js/screens/exercise.js', '/js/screens/log.js',
  '/js/screens/summary.js', '/js/screens/progress.js', '/js/screens/profile.js',
  '/fonts/archivo.woff2', '/fonts/bigshoulders-700.woff2', '/fonts/bigshoulders-800.woff2',
  '/icons/icon-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, STATIC, IMG]);
    for (const name of await caches.keys()) if (name.startsWith('kilo-') && !keep.has(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 4000))
    ]);
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(request)) || (fallbackUrl && (await cache.match(fallbackUrl)));
    if (hit) return hit;
    return fetch(request);
  }
}
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
  return res;
}
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const fresh = fetch(request).then((res) => { if (res && res.ok) cache.put(request, res.clone()); return res; }).catch(() => null);
  return hit || (await fresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Exercise photos from the public-domain library on GitHub.
  if (url.hostname === 'raw.githubusercontent.com') { event.respondWith(cacheFirst(req, IMG)); return; }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;

  if (req.mode === 'navigate') { event.respondWith(networkFirst(req, SHELL, '/index.html')); return; }
  if (url.pathname.startsWith('/img/')) { event.respondWith(cacheFirst(req, IMG)); return; }
  if (url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/icons/')) { event.respondWith(cacheFirst(req, STATIC)); return; }
  if (url.pathname.startsWith('/data/')) { event.respondWith(staleWhileRevalidate(req, STATIC)); return; }
  event.respondWith(networkFirst(req, SHELL));
});

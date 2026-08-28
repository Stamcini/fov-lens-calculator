/* ============================================================================
   FOV & FOCAL LENGTH CALCULATOR — service worker (sw.js)
   Caches the whole app shell so the tool loads instantly and works fully
   offline once installed (or after the first visit). Pure, no dependencies.

   Strategy
   --------
   - Documents (page navigations) are served NETWORK-FIRST: a freshly deployed
     index.html reaches the installed app on its next load instead of the old
     SW handing out a stale cached copy. The cache is the offline fallback.
   - Everything else (JS, CSS, icons, manifest) is served CACHE-FIRST: these
     are static and immutable within a cache version, so cache-first is fast
     and safe.
   - The cache is versioned (CACHE below). Bump the version whenever a
     precached file changes; the old version is dropped on activate.

   skipWaiting() + clients.claim() are deliberate: this is a tiny static tool,
   so new deploys take effect immediately rather than on the next cold launch.
   ========================================================================== */
'use strict';

const CACHE = 'fov-lens-v2';

// Everything the app needs to run offline, relative to the worker's scope.
// './index.html' is the document entry (no separate './' — that 301-redirects
// on some hosts and would add a redundant cache key).
const PRECACHE = [
  './index.html',
  './optics.js',
  './app.js',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-16.png',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-192.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];

// Install: build the offline shell up front, then take over immediately.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

// Activate: drop any caches from older versions, then claim all open tabs.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // --- Document navigations: network-first, cache as the offline fallback. ---
  // The query/hash is stripped for the cache key so deep links such as
  // index.html?mode=focal share the single cached document (the app rewrites
  // the URL with ?mode= so those links are shareable).
  if (req.mode === 'navigate') {
    const doc = new URL(req.url);
    doc.search = '';
    doc.hash = '';
    const key = doc.toString();
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
          return res;
        })
        .catch(() =>
          caches.open(CACHE).then((c) =>
            c.match(key).then((hit) => hit || c.match('./index.html'))
          )
        )
    );
    return;
  }

  // --- Sub-resources: cache-first, scoped to the current cache version. ---
  // A network fetch fills any gap; if the network itself fails we fall back to
  // whatever is cached rather than erroring.
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res.ok && new URL(req.url).origin === self.location.origin) {
            const copy = res.clone();
            cache.put(req, copy).catch(() => {});
          }
          return res;
        }).catch(() =>
          // Network failed and it's not a cached asset (only possible for a new
          // file not yet in the precache): return a clean 503 instead of letting
          // respondWith() resolve to undefined.
          cache.match(req).then((hit) => hit || new Response('', { status: 503, statusText: 'Offline' }))
        );
      })
    )
  );
});

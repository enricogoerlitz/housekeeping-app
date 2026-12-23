// Service worker of the web app (spec 0003, AC-004: the app starts without network; spec 0093,
// ADR-0023: a fast start and only what changed after a new version).
// Built by scripts/finish-web-export.mjs: workbox-build injects the precache list below
// (PRECACHE). Plain code without Workbox runtime libraries, so nothing else is fetched.
//
// Rules:
// - Only same-origin GET requests of files in PRECACHE are answered from the store. Supabase
//   (API, auth, functions, realtime), version.json and every other origin always go
//   to the network, never into a store.
// - One store for every version. A file is kept under its address plus its revision; a file with
//   a content hash in its name has no revision. So a new version fetches only what changed, and
//   files no version lists any more go when the new worker takes over.
// - Navigations: the stored index.html at once, without waiting for the network. A new version
//   installs in the background; the app's "Neu laden" (version check, ADR-0015) takes it.
// - Fonts are not fetched at install: a font is stored the first time the page loads it, so only
//   the chosen design's fonts are kept. Fonts loaded before the worker controlled the page (the
//   very first visit) are announced by register-sw.js ("cache-fonts").

const PRECACHE = self.__WB_MANIFEST;
const CACHE = 'housekeeping-files';
/** The stores of earlier builds (one per version), removed once. */
const OLD_CACHE_PREFIX = 'housekeeping-precache-';
const INDEX_PATH = '/index.html';
const ON_DEMAND = /\.(ttf|otf|woff2?)$/;
// Paths a reverse proxy could forward to Supabase on the same origin: never stored.
const NEVER_CACHE = ['/rest/', '/auth/', '/functions/', '/realtime/', '/storage/', '/graphql/'];

/** Where each listed file is kept: its address, plus the revision when it has one. */
const KEYS = new Map(
  PRECACHE.map((entry) => {
    const url = new URL(entry.url, self.location.origin);
    const key = new URL(url.href);
    if (entry.revision) key.searchParams.set('__rev', entry.revision);
    return [url.href, key.href];
  }),
);

/**
 * A file with a revision (index.html, theme-boot.js …) is fetched past the HTTP cache, so the new
 * version is stored. A name with a content hash never changes: the HTTP cache may answer, so the
 * first visit does not download again what the page just loaded (spec 0195, P11-05).
 */
function storeFile(cache, url, key) {
  const revised = key !== url;
  return fetch(new Request(url, revised ? { cache: 'reload' } : {})).then((response) => {
    if (!response.ok) throw new Error(`precache: ${url} answered ${response.status}`);
    return cache.put(key, response);
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          [...KEYS]
            .filter(([url]) => !ON_DEMAND.test(new URL(url).pathname))
            .map(([url, key]) =>
              cache.match(key).then((stored) => stored ?? storeFile(cache, url, key)),
            ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const wanted = new Set(KEYS.values());
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith(OLD_CACHE_PREFIX))
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => caches.open(CACHE))
      .then((cache) =>
        cache
          .keys()
          .then((requests) =>
            Promise.all(
              requests
                .filter((request) => !wanted.has(request.url))
                .map((request) => cache.delete(request)),
            ),
          ),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * A listed file from the store, else from the network (and then stored). Always the listed address
 * itself: a navigation to any path stores index.html, never what that path answered.
 */
function listed(href) {
  const key = KEYS.get(href);
  return caches.open(CACHE).then((cache) =>
    cache.match(key).then((stored) => {
      if (stored) return stored;
      return fetch(href).then((response) => {
        if (!response.ok) return response;
        // Stored before it is handed on, so the worker is not stopped halfway through.
        return cache
          .put(key, response.clone())
          .catch(() => undefined)
          .then(() => response);
      });
    }),
  );
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHE.some((prefix) => url.pathname.startsWith(prefix))) return;

  if (request.mode === 'navigate') {
    if (KEYS.has(url.origin + INDEX_PATH)) event.respondWith(listed(url.origin + INDEX_PATH));
    return;
  }
  const href = url.origin + url.pathname;
  if (!KEYS.has(href)) return;
  event.respondWith(listed(href));
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'cache-fonts' || !Array.isArray(data.urls)) return;
  const wanted = [];
  for (const raw of data.urls) {
    if (typeof raw !== 'string') continue;
    let url;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    const href = url.origin + url.pathname;
    if (url.origin === self.location.origin && KEYS.has(href) && ON_DEMAND.test(url.pathname)) {
      wanted.push(href);
    }
  }
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        wanted.map((href) => {
          const key = KEYS.get(href);
          return cache
            .match(key)
            .then((stored) => stored ?? storeFile(cache, href, key))
            .catch(() => undefined);
        }),
      ),
    ),
  );
});

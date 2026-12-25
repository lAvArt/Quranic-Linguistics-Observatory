// v3: rebrand — new manifest colors/name + recolored icons (cache-first
// would otherwise pin the old slate-blue splash on installed PWAs).
// v4: the corpus file is kept, so the observatory opens offline.
const SW_VERSION = "4";
const STATIC_CACHE = `qcv-static-${SW_VERSION}`;
const PAGE_CACHE = `qcv-pages-${SW_VERSION}`;

const STATIC_DESTINATIONS = new Set(["style", "script", "font", "image", "manifest"]);

/** The corpus file, named after a hash of its content (npm run data:corpus). */
const CORPUS_PATH = /^\/data\/corpus\.[0-9a-f]+\.json$/;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== PAGE_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);

  if (cached) {
    return cached;
  }

  const response = await fetch(request);
  if (response && response.ok) {
    void cache.put(request, response.clone());
  }
  return response;
}

async function corpusFirst(event) {
  const { request } = event;
  const cache = await caches.open(STATIC_CACHE);
  // The page asks for "reload" when the copy it was given turned out damaged.
  const cached = request.cache === "reload" ? undefined : await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(
      (async () => {
        await cache.put(request, copy);
        // Only now: until the new file is stored, the old one still serves an
        // offline page from the previous release.
        for (const key of await cache.keys()) {
          if (key.url !== request.url && CORPUS_PATH.test(new URL(key.url).pathname)) await cache.delete(key);
        }
      })()
    );
  }
  return response;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      void cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (CORPUS_PATH.test(url.pathname)) {
    event.respondWith(corpusFirst(event));
    return;
  }

  const isStaticAsset =
    STATIC_DESTINATIONS.has(request.destination) ||
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.endsWith(".svg");

  if (isStaticAsset) {
    event.respondWith(cacheFirst(request));
  }
});

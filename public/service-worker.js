/* global self, caches, fetch, URL, Response */

const offlineCache = "go-irl-offline-v7";
const assetCache = "go-irl-assets-v1";
const maxCachedAssets = 200;
const offlineUrl = "/offline.html";
// Read-only offline viewer uses its separately projected public summaries; never cache API responses.
const appShellUrls = [offlineUrl];
const artworkPath = /^\/services\/(?:cards-3x4|sheets-9x16|share-6x5|icons|portfolio-3x4|category-backgrounds)\/[a-z0-9_-]+\.(?:webp|png|jpe?g|avif|svg)$/i;

// Build output only. The hash in the name changes with the content, so a stored copy never goes stale.
const hashedAssetPath = /^\/assets\/(?:[a-z0-9_.-]+-)?go-irl-v0-[a-z0-9_-]{8,}\.(?:js|css|woff2?|webp|png|jpe?g|avif|svg)$/i;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(offlineCache).then((cache) => cache.addAll(appShellUrls)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("go-irl-offline-") && key !== offlineCache).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const matchOffline = (request) => caches.match(request, { cacheName: offlineCache });

const isPublicArtwork = (request, url) =>
  artworkPath.test(url.pathname) && !url.search &&
  !request.headers.has("authorization") && !request.headers.has("range") &&
  request.cache !== "no-store";

const canCacheArtwork = (response) => {
  const contentType = response.headers.get("content-type") || "";
  const cacheControl = response.headers.get("cache-control") || "";
  const vary = response.headers.get("vary") || "";
  return response.ok && response.status === 200 && !response.redirected &&
    contentType.startsWith("image/") &&
    !/(?:^|,)\s*(?:private|no-store|no-cache)(?:\s*[=,]|\s*$)/i.test(cacheControl) &&
    !vary.split(",").some((field) => ["*", "cookie", "authorization"].includes(field.trim().toLowerCase()));
};

const isHashedAsset = (request, url) =>
  hashedAssetPath.test(url.pathname) && !url.search &&
  !request.headers.has("authorization") && !request.headers.has("range") &&
  request.cache !== "no-store" && request.cache !== "reload";

const loadHashedAsset = async (request) => {
  let cache = null;
  try {
    cache = await caches.open(assetCache);
    const stored = await cache.match(request);
    if (stored) return stored;
  } catch {
    // Without storage the asset simply comes from the network.
  }

  const response = await fetch(request);
  // A missing file may be answered with the HTML shell, which must never be stored as code.
  const isAsset = response.status === 200 && !response.redirected &&
    !(response.headers.get("content-type") || "text/html").startsWith("text/html");
  if (cache && isAsset) {
    try {
      await cache.put(request, response.clone());
      const stored = await cache.keys();
      await Promise.all(stored.slice(0, Math.max(0, stored.length - maxCachedAssets)).map((key) => cache.delete(key)));
    } catch {
      // A storage error must not replace a valid network response.
    }
  }
  return response;
};

self.addEventListener("fetch", (event) => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== "GET" || requestUrl.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request, { cache: "no-store" })
        .catch(async () => (await matchOffline(offlineUrl)) || Response.error()),
    );
    return;
  }

  if (isHashedAsset(event.request, requestUrl)) {
    event.respondWith(loadHashedAsset(event.request));
    return;
  }

  // Apart from hashed build files, only known public, anonymous static artwork can enter Cache Storage.
  if (isPublicArtwork(event.request, requestUrl)) {
    event.respondWith(
      fetch(event.request, { credentials: "omit", cache: "no-cache" })
        .then(async (response) => {
          try {
            const cache = await caches.open(offlineCache);
            if (canCacheArtwork(response)) {
              await cache.put(event.request, response.clone());
            } else {
              await cache.delete(event.request);
            }
          } catch {
            // A storage error must not replace a valid network response.
          }
          return response;
        })
        .catch(async () => (await matchOffline(event.request)) || Response.error()),
    );
    return;
  }

  // Never serve or persist private/API/auth responses from Cache Storage.
  // Use fresh network responses for all other same-origin GETs.
  event.respondWith(fetch(event.request, { cache: "no-store" }));
});

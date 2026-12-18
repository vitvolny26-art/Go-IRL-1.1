/* global self, caches, fetch, URL, Response */

const offlineCache = "go-irl-offline-v7";
const offlineUrl = "/offline.html";
const appShellUrls = [offlineUrl];
const artworkPath = /^\/services\/(?:cards-3x4|sheets-9x16|share-6x5|icons|portfolio-3x4|category-backgrounds)\/[a-z0-9_-]+\.(?:webp|png|jpe?g|avif|svg)$/i;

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

  // Only known public, anonymous static artwork can enter Cache Storage.
  if (isPublicArtwork(event.request, requestUrl)) {
    event.respondWith(
      fetch(event.request, { credentials: "omit", cache: "no-store" })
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
  // Use fresh network responses for application assets and other same-origin GETs.
  event.respondWith(fetch(event.request, { cache: "no-store" }));
});

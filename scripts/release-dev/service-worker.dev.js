/* global self, caches, fetch, URL, Response */
// DEV artifact only. The only cached resource is a locally generated, generic offline page.
const cacheName = "go-irl-offline-dev-__RELEASE_ID__";
const offlineUrl = "/offline.html";
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // Never cache a network response, even for the offline page.
    await cache.put(offlineUrl, new Response("<!doctype html><html lang='ru'><meta charset='utf-8'><title>GO IRL — нет соединения</title><body>Нет соединения</body></html>", {headers: {"content-type": "text/html; charset=utf-8"}}));
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("go-irl-offline-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;
  // All same-origin GETs use network-only; no generic cache fallback.
  const navigation = request.mode === "navigate" &&
    !url.search && !request.headers.has("authorization") &&
    ["/", "/activities", "/services", "/offers"].includes(url.pathname);
  event.respondWith(fetch(request, {cache:"no-store"}).catch(async () => {
    if (!navigation) return Response.error();
    const cache = await caches.open(cacheName);
    return (await cache.match(offlineUrl)) || Response.error();
  }));
});

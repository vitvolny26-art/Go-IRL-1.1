export type PwaOfflineReadiness = "preparing" | "ready" | "unavailable";
type WorkerRegistrar = Pick<ServiceWorkerContainer, "register" | "controller" | "addEventListener">;
type OfflineCacheReader = Pick<CacheStorage, "match">;
const offlineCacheName = "go-irl-offline-v7";

// Register from the common entry immediately. Waiting for all page resources
// or a lazy route can leave an installed PWA without a usable offline shell.
export async function startPwaRegistration(
  serviceWorker: WorkerRegistrar | undefined,
  cacheStorage: OfflineCacheReader | undefined,
  publish: (state: PwaOfflineReadiness) => void,
): Promise<void> {
  if (!serviceWorker || !cacheStorage) { publish("unavailable"); return; }
  let revision = 0;
  const refresh = async (failure = false) => {
    const current = ++revision;
    let ready = false;
    try {
      ready = Boolean(serviceWorker.controller && (await cacheStorage.match("/offline.html", { cacheName: offlineCacheName }))?.ok);
    } catch { /* storage not available */ }
    if (current === revision) publish(ready ? "ready" : failure || serviceWorker.controller ? "unavailable" : "preparing");
  };
  try {
    serviceWorker.addEventListener("controllerchange", () => { void refresh(); });
    const registration = await serviceWorker.register("/service-worker.js", { updateViaCache: "none" });
    await refresh();
    await registration.update();
  } catch {
    // An update failure must not invalidate an already usable offline shell.
    await refresh(true);
  }
}

let state: PwaOfflineReadiness = "preparing";
let started = false;
const listeners = new Set<() => void>();
export const getPwaOfflineReadiness = () => state;
export const subscribePwaOfflineReadiness = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function registerPwaServiceWorker(): void {
  if (started || typeof window === "undefined" || typeof navigator === "undefined") return;
  started = true;
  const publish = (next: PwaOfflineReadiness) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  };
  try { void startPwaRegistration(navigator.serviceWorker, window.caches, publish); }
  catch { publish("unavailable"); }
}

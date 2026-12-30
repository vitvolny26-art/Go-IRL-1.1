type LoadTarget = {
  addEventListener(type: "load", listener: () => void, options: { once: true }): void;
};

type WorkerRegistrar = Pick<ServiceWorkerContainer, "register">;

/**
 * Both app entry modules are dynamically imported. The document's load event
 * can already have fired by the time the module is evaluated.
 */
export function schedulePwaRegistration(
  documentState: Pick<Document, "readyState">,
  loadTarget: LoadTarget,
  serviceWorker?: WorkerRegistrar,
): void {
  if (!serviceWorker) return;

  let started = false;
  const register = async () => {
    if (started) return;
    started = true;
    try {
      const registration = await serviceWorker.register("/service-worker.js", { updateViaCache: "none" });
      await registration.update();
    } catch {
      // Offline or restricted clients must still be able to start the app.
    }
  };

  if (documentState.readyState === "complete") {
    void register();
  } else {
    loadTarget.addEventListener("load", () => { void register(); }, { once: true });
  }
}

export function registerPwaServiceWorker(): void {
  if (typeof window === "undefined" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  schedulePwaRegistration(document, window, navigator.serviceWorker);
}

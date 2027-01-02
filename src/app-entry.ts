import "./city-posters/city-posters.css";
import { installClientErrorReporting } from "./clientErrorReporting";
import { registerPwaServiceWorker } from "./pwaRegistration";
import { cityPostersTelegramSlug, cityPostersTelegramTarget } from "./city-posters/events/cityPostersEntryKind";
import { hasLaunchSurfaceRequest } from "./launchNavigation";

installClientErrorReporting();

if (import.meta.env.PROD) registerPwaServiceWorker();

async function boot() {
  let normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";
  const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param
    || new URLSearchParams(window.location.search).get("startapp");
  const cityPosterSlug = cityPostersTelegramSlug(startParam);
  if (normalizedPath === "/" && cityPosterSlug && !hasLaunchSurfaceRequest()) {
    // Select the real domain before mounting anything; a failed lookup still opens the exact event detail.
    let target = cityPostersTelegramTarget(cityPosterSlug, null);
    try {
      const { loadCityPostersEventBySlug } = await import("./city-posters/events/cityPostersEventRepository");
      const { getStoredUiLanguage } = await import("./i18n");
      const row = await loadCityPostersEventBySlug(cityPosterSlug, getStoredUiLanguage("ru"));
      target = cityPostersTelegramTarget(cityPosterSlug, row);
    } catch { /* The detail view handles unavailable events and retry. */ }
    window.history.replaceState(null, "", target);
    normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";
  }
  if (normalizedPath === "/city-posters") {
    void import("./city-posters/entry");
  } else if (normalizedPath === "/cinema/approval") {
    void import("./cinema-approval/entry");
  } else {
    void import("./main");
  }
}

void boot();

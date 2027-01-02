import { isLoggedOutBrowserGuest } from "./authSession";
import { servicesMiniAppCatalogEntry } from "./appDomainRoutes";
import { webAuthCallbackPath } from "./auth/webAuthFlow";
import { parseBeautyStartAttribution, parseBeautyStartParam, parseMasterStartParam, buildMasterPublicLink } from "./beauty/beautyPublicSlug";
import { isPublicGuestAppRoute } from "./guestAppAccess";
import { prepareCanonicalGuestAppRuntime } from "./guestAppRuntime";
import { consumeLaunchSurfaceRequest } from "./launchNavigation";
import { useAppStore } from "./store";

export type LaunchSurface = "launch" | "app";

type LaunchLocation = {
  pathname: string;
  hash: string;
  search: string;
  telegramStartParam?: string;
};

type StoredTrustedSession = {
  accessToken?: string;
  expiresAt?: number;
  source?: string;
  user?: { userKey?: string };
};

const trustedSessionStorageKey = "go-irl-trusted-session-v2";

const hasFreshTrustedBrowserSession = () => {
  if (typeof window === "undefined") return false;
  try {
    const session = JSON.parse(window.sessionStorage.getItem(trustedSessionStorageKey) || "null") as StoredTrustedSession | null;
    return Boolean(
      session?.accessToken
      && session.user?.userKey
      && (session.source === "trusted-telegram" || session.source === "trusted-provider")
      && Number(session.expiresAt) > Math.floor(Date.now() / 1000) + 60,
    );
  } catch {
    return false;
  }
};

export const isCanonicalWebGuest = (telegramStartParam?: string) =>
  typeof window !== "undefined"
  && (window.location.hostname === "go-irl.fun" || isLoggedOutBrowserGuest())
  && !telegramStartParam
  && !window.Telegram?.WebApp?.initData
  && !hasFreshTrustedBrowserSession();

export const isCanonicalGuestAppRoute = isPublicGuestAppRoute;

export const resolveLaunchSurface = ({
  pathname,
  hash,
  search,
  telegramStartParam,
}: LaunchLocation): LaunchSurface => {
  const normalizedPath = pathname.replace(/\/+$/, "");
  if (consumeLaunchSurfaceRequest()) return "launch";
  if (normalizedPath === webAuthCallbackPath) return "app";
  if (normalizedPath === "/offers") {
    if (isCanonicalWebGuest(telegramStartParam)) prepareCanonicalGuestAppRuntime();
    useAppStore.setState({ view: "discover" });
    return "app";
  }
  const startParam = telegramStartParam || new URLSearchParams(search).get("startapp") || "";
  if (isCanonicalWebGuest(startParam)) {
    if (isCanonicalGuestAppRoute(normalizedPath)) {
      prepareCanonicalGuestAppRuntime();
      return "app";
    }
    return "launch";
  }

  const cityPosterPrefix = "city-poster-";
  if (startParam.startsWith(cityPosterPrefix) && startParam.length > cityPosterPrefix.length) {
    const cityPosterSlug = startParam.slice(cityPosterPrefix.length);
    if (typeof window !== "undefined") {
      const target = new URL("/offers", window.location.origin);
      target.searchParams.set("event", cityPosterSlug);
      window.location.assign(`${target.pathname}${target.search}`);
    }
    return "app";
  }
  const master = parseMasterStartParam(startParam);
  const beautySlug = parseBeautyStartParam(startParam);
  const beautyAttribution = parseBeautyStartAttribution(startParam);
  if (master || beautySlug) {
    if (typeof window !== "undefined" && (!normalizedPath || (normalizedPath === "/services" && new URLSearchParams(search).has("beauty")))) {
      const target = new URL(master?.profession ? buildMasterPublicLink(master.profession, master.slug) : `/beauty/${master?.slug || beautySlug}`, window.location.origin);
      if (master?.attributed) { target.searchParams.set("source", "telegram"); target.searchParams.set("medium", "message"); }
      if (beautyAttribution.source) target.searchParams.set("source", beautyAttribution.source);
      if (beautyAttribution.medium) target.searchParams.set("medium", beautyAttribution.medium);
      window.history.replaceState(null, "", `${target.pathname}${target.search}`);
    }
    return "app";
  }
  if (normalizedPath !== "") return "app";
  // The Services intent is consumed at boot; returning home must not reopen it.
  if (servicesMiniAppCatalogEntry(startParam)) return "launch";
  if (startParam) return "app";
  if (hash === "#activities" || hash === "#services") return "app";
  return "launch";
};

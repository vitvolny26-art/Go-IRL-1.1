const localePathSuffix = "(?:/(?:ru|uk|cs|en|pl|sk))?";
const uuidLikeSegment = "[^/?#]+";

export const normalizeAppPath = (pathname: string) => pathname.replace(/\/+$/, "") || "/";

// A public Telegram launch intent, never an activity ID or arbitrary URL.
export const servicesMiniAppCatalogEntry = (startParam: string | null | undefined) =>
  startParam === "services" ? { path: "/services", view: "explore" as const } : null;

// Only domain entry points opt into recommendations. Explicit catalog, profile,
// offer and deep-link routes retain their existing handling.
export const defaultDomainEntryView = (pathname: string): "discover" | undefined => {
  const normalized = normalizeAppPath(pathname);
  return normalized === "/activities" || normalized === "/services" ? "discover" : undefined;
};

export const isServicesDomainPath = (pathname: string) => {
  const normalized = normalizeAppPath(pathname);
  return normalized === "/services" || new RegExp(`^/beauty/${uuidLikeSegment}${localePathSuffix}$`, "i").test(normalized);
};

export const isOffersDomainPath = (pathname: string) => normalizeAppPath(pathname) === "/offers";

export const isActivitiesDomainPath = (pathname: string) => {
  const normalized = normalizeAppPath(pathname);
  return normalized === "/activities"
    || new RegExp(`^/e/${uuidLikeSegment}${localePathSuffix}$`, "i").test(normalized)
    || new RegExp(`^/join/${uuidLikeSegment}${localePathSuffix}$`, "i").test(normalized);
};

export const shouldShowInternalHeader = ({
  pathname,
  selected,
  view,
}: {
  pathname: string;
  selected: boolean;
  view: string;
}) => selected
  || view !== "home"
  || isActivitiesDomainPath(pathname)
  || isServicesDomainPath(pathname)
  || isOffersDomainPath(pathname);

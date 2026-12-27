import { resolveGoIrlLaunchContext } from "../clientSurface";
import { getTelegramWebApp } from "../telegram";

const canonicalOrigin = "https://go-irl.fun";
const workspacePath = "/beauty/workspace";
const profileIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fragmentPrefix = "#calendar-connect=";

/** Only a non-secret, server-owned professional ID, never a grant or credential. */
export function privateCalendarBrowserUrl(profileId: string): string {
  if (!profileIdPattern.test(profileId)) throw Error("calendar_profile_required");
  return canonicalOrigin + workspacePath + fragmentPrefix + profileId.toLowerCase();
}

export function readCalendarBrowserHandoff(pathname: string, hash: string): string | null {
  if (pathname.replace(/\/+$/, "") !== workspacePath || !hash.startsWith(fragmentPrefix)) return null;
  const id = hash.slice(fragmentPrefix.length);
  return profileIdPattern.test(id) ? id.toLowerCase() : null;
}

export function isCalendarBrowserHandoff(): boolean {
  return typeof window !== "undefined" && readCalendarBrowserHandoff(window.location.pathname, window.location.hash) !== null;
}

export function calendarHandoffMatches(expected: string | null, actual: string | undefined): boolean {
  return expected === null || (typeof actual === "string" && expected === actual.toLowerCase());
}

/** Detect a real launch, not merely the Telegram SDK object on every webpage. */
export function isEmbeddedCalendarContext(): boolean {
  return typeof window !== "undefined" && resolveGoIrlLaunchContext({
    telegram: window.Telegram,
    userAgent: navigator.userAgent,
  }).inAppBrowser;
}

export function openPrivateCalendarBrowser(profileId: string): boolean {
  try {
    const url = privateCalendarBrowserUrl(profileId);
    const webApp = getTelegramWebApp();
    if (!webApp?.openLink) return false;
    webApp.openLink(url, { try_instant_view: false });
    return true;
  } catch {
    return false;
  }
}

// This stamp only invalidates browser copies of GO IRL sessions. It isn't an auth credential.
export const browserLogoutKey = "go-irl-web-logout-v1";
const sessionStampKey = "go-irl-web-session-stamp-v1";

export function readBrowserLogoutStamp(): string | null {
  try { return window.localStorage.getItem(browserLogoutKey); } catch { return null; }
}

export function recordBrowserLogout() {
  const stamp = globalThis.crypto?.randomUUID?.() ?? String(Date.now());
  try { window.localStorage.setItem(browserLogoutKey, stamp); } catch { /* Session storage is still cleared. */ }
}

export function stampBrowserSession() {
  const stamp = readBrowserLogoutStamp();
  if (stamp) window.sessionStorage.setItem(sessionStampKey, stamp);
}

export function isBrowserSessionCurrent() {
  const stamp = readBrowserLogoutStamp();
  return !stamp || window.sessionStorage.getItem(sessionStampKey) === stamp;
}

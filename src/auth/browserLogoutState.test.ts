import { afterEach, describe, expect, it, vi } from "vitest";
import { browserLogoutKey, isBrowserSessionCurrent, readBrowserLogoutStamp, recordBrowserLogout, stampBrowserSession } from "./browserLogoutState";

function storage() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("browser GO IRL sign-out", () => {
  it("invalidates old provider sessions but allows a new explicit login", () => {
    const currentTab = storage();
    const oldTab = storage();
    const browser = { localStorage: storage(), sessionStorage: currentTab };
    vi.stubGlobal("window", browser);
    expect(isBrowserSessionCurrent()).toBe(true);
    recordBrowserLogout();
    expect(readBrowserLogoutStamp()).toBeTruthy();
    expect(isBrowserSessionCurrent()).toBe(false);
    stampBrowserSession();
    expect(isBrowserSessionCurrent()).toBe(true);
    browser.sessionStorage = oldTab;
    expect(isBrowserSessionCurrent()).toBe(false);
    recordBrowserLogout();
    browser.sessionStorage = currentTab;
    expect(isBrowserSessionCurrent()).toBe(false);
  });

  it("records only an origin-local stamp and preserves unrelated preferences", () => {
    const browser = { localStorage: storage(), sessionStorage: storage() };
    vi.stubGlobal("window", browser);
    browser.localStorage.setItem("go-irl-city", "olomouc");
    browser.sessionStorage.setItem("unrelated", "preserve");
    recordBrowserLogout();
    expect(browser.localStorage.getItem(browserLogoutKey)).not.toBeNull();
    expect(browser.localStorage.getItem("go-irl-city")).toBe("olomouc");
    expect(browser.sessionStorage.getItem("unrelated")).toBe("preserve");
  });
});

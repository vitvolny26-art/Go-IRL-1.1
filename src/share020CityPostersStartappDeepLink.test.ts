import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
const entry = readFileSync(new URL("./app-entry.ts", import.meta.url), "utf8");

describe("SHARE020 City Posters Telegram startup dispatch", () => {
  it("resolves the exact public occurrence before importing the full domain", () => {
    expect(entry).toContain("loadCityPostersEventBySlug(cityPosterSlug");
    expect(entry).toContain('window.history.replaceState(null, "", target)');
    expect(entry.indexOf("window.history.replaceState")).toBeLessThan(entry.indexOf('import("./city-posters/entry")'));
    expect(entry).toContain("!hasLaunchSurfaceRequest()");
  });
  it("does not navigate a second time after app-entry resolves the City Posters detail", () => {
    expect(app).toContain('startParam?.startsWith("city-poster-")');
    expect(app).not.toContain('window.location.assign(`/city-posters?event=');
  });
});

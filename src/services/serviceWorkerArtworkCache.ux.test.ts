import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(process.cwd(), "public/service-worker.js"), "utf8");
const mainSource = readFileSync(resolve(process.cwd(), "src/main.tsx"), "utf8");
const registrationSource = readFileSync(resolve(process.cwd(), "src/pwaRegistration.ts"), "utf8");
const cityPostersEntry = readFileSync(resolve(process.cwd(), "src/city-posters/entry.tsx"), "utf8");

describe("service artwork cache policy", () => {
  it("rotates the old cache namespace and precaches only the offline fallback", () => {
    expect(source).toContain("go-irl-offline-v7");
    expect(source).toContain("const appShellUrls = [offlineUrl]");
  });

  it("forces both application entries to check the service worker without HTTP cache", () => {
    for (const entry of [mainSource, cityPostersEntry]) {
      expect(entry).toContain("if (import.meta.env.PROD) registerPwaServiceWorker();");
    }
    expect(registrationSource).toContain('register("/service-worker.js", { updateViaCache: "none" })');
    expect(registrationSource).toContain("await registration.update()");
  });

  it("executes the real worker in the isolated cache lifecycle regression suite", () => {
    expect(() => execFileSync(process.execPath, [
      "--test",
      resolve(process.cwd(), "scripts/test-service-worker-cache.mjs"),
    ], { stdio: "pipe" })).not.toThrow();
  });
});

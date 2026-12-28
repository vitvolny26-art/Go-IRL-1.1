import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const css=readFileSync(new URL("./desktop-web-polish.css",import.meta.url),"utf8");
const profile=readFileSync(new URL("./beauty/beauty-professional-photo-square.css",import.meta.url),"utf8");
const profileOverrides=readFileSync(new URL("./beauty/beauty-professional-profile-overrides.css",import.meta.url),"utf8");
describe("desktop web responsive contracts",()=>{
  it("uses available viewport height for the launcher and preserves two columns",()=>{
    expect(css).toContain("--desktop-launch-card-height: clamp(120px, calc((100dvh");
    expect(css).toContain("repeat(2, minmax(0, 1fr))");
    expect(css).toContain("--desktop-launch-grid-width: min(100%, 1080px");
    expect(css).toContain("height: var(--desktop-launch-card-height)");
    expect(css).toContain("--desktop-service-category-height: clamp(180px");
    expect(css).toContain("max-height: var(--desktop-service-category-height)");
    expect(css).toContain('html[data-go-irl-client="web"] .launch-home .launch-domain-card');
  });
  it("reserves address width and unifies profession assets in the same profile geometry",()=>{
    expect(css).toContain("44px fit-content(70px) fit-content(78px) minmax(0, 1fr)");
    expect(css).toContain("minmax(230px, 31%) minmax(0, 1fr)");
    expect(profile).toContain(".beauty-pro-profile-portrait-fallback");
    expect(profile).toContain(".beauty-pro-profile-category-cover");
    for(const profession of ["nails","hairdresser","barber","massage"])expect(profileOverrides).toContain(`.beauty-pro-profile-shell--${profession}`);
    expect(profileOverrides).toContain("var(--web-profile-artwork) center top / cover");
  });
});

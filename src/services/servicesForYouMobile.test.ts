import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("./services-for-you-mobile.css", import.meta.url), "utf8");
const activityCss = readFileSync(new URL("../glass-event-card.css", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

describe("Services For You Activity geometry", () => {
  it("uses the same responsive card size and action height as Activity", () => {
    expect(indexHtml).toContain('/src/services/services-for-you-mobile.css');
    expect(css).toContain("@media (max-width: 959px)");
    expect(css).toContain("flex: 0 0 min(92vw, 420px) !important");
    expect(css).toContain("scroll-snap-type: x proximity");
    for (const token of ["min-height", "padding", "radius", "action-height", "action-gap"]) {
      expect(activityCss).toContain(`var(--feed-card-${token})`);
      expect(css).toContain(`var(--feed-card-${token})`);
    }
    expect(css).toContain('data-artwork-variant="sheet"');
    expect(css).not.toContain(".services-catalog-view");
    expect(css).not.toContain(".activity-stack");
    expect(css).not.toContain("100dvh");
  });

  it("keeps facts and both buttons in normal bottom-aligned flow", () => {
    expect(css).toContain("margin: auto -12px 0 !important");
    expect(css).toContain("margin: 14px 0 0 !important");
    expect(css).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(css).toContain("min-height: var(--feed-card-meta-height) !important");
    expect(css).toContain("position: relative !important");
    expect(css).toContain("inset: auto !important");
    expect(css).toContain("rgba(12, 8, 18, .56) 100%");
    expect(css).not.toMatch(/bottom:\s*\d+px/);
  });
});

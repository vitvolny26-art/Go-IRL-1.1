import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("./service-catalog-meta.css", import.meta.url), "utf8");
const oldCatalog = readFileSync(new URL("../event-catalog-share-card.css", import.meta.url), "utf8");
const legacyOverrides = readFileSync(new URL("./service-activity-card-overrides.css", import.meta.url), "utf8");
const responsive = readFileSync(new URL("../responsive-shell.css", import.meta.url), "utf8");

describe("Catalog metadata dividers", () => {
  it("derives two dividers from actual price and location cells, with no background gradient or table outline", () => {
    expect(css).toContain("grid-template-columns: 48px fit-content(42%) minmax(0, 1fr)");
    expect(css).toContain(":is(.service-price,.service-location)");
    expect(css.match(/border-left: 1px solid/g)).toHaveLength(1);
    expect(css).toContain("border: 0 !important");
    expect(css).toContain("background: transparent !important");
    expect(css).not.toContain("linear-gradient");
    for (const source of [oldCatalog, legacyOverrides, responsive]) expect(source).not.toMatch(/\.services-catalog-view[^{}]*\.services-professional-meta\s*\{/);
  });
  it("uses natural icon and text layout inside each cell without fixed transforms", () => {
    expect(css).toContain("position: static !important");
    expect(css).toContain("transform: none !important");
    expect(css).toContain("overflow-wrap: anywhere !important");
    expect(css).toContain("min-width: 0 !important");
    expect(css).toContain(".service-meta-date-item");
  });
});

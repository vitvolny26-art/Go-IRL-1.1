import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const styles = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const catalog = readFileSync(resolve(process.cwd(), "src/offers/OffersCatalog.tsx"), "utf8");
const presentation = readFileSync(resolve(process.cwd(), "src/offers/OfferPresentation.tsx"), "utf8");

describe("AFISHI007 Noc vědy offers placement", () => {
  it("loads the exact published Noc vědy event into /offers for all four approved cities", () => {
    expect(app).toContain('const nocVedyOfferCities = new Set(["praha", "brno", "ostrava", "olomouc"])');
    expect(app).toContain('window.location.pathname.replace(/\\/+$/, "") === "/offers"');
    expect(app).toContain('loadCityPostersEventBySlug(nocVedySlug, language)');
    expect(app).toContain("addLegacyOffer(nocVedyOffer,");
    expect(app).toContain('coverUrl: "/afishi/noc-vedy-2026.webp"');
    expect(app).toContain("legacyOffers={legacyOffers}");
  });

  it("shows square cover cards and an overlaid full-page detail", () => {
    expect(catalog).toContain('className="offers-promo-grid"');
    expect(styles).toMatch(/\.offer-promo-card--catalog\s*\{[^}]*aspect-ratio: 1 \/ 1/);
    expect(styles).toMatch(/\.offer-promo-media img, \.offer-detail-media img\s*\{[^}]*object-fit: cover/);
    expect(styles).toContain(".offer-detail-content");
  });

  it("keeps planning and sharing and moves official links into the detail page", () => {
    expect(presentation).toContain("planCityPostersEventBySlug(offer.cityId, offer.canonicalSlug)");
    expect(presentation).toContain("sharePreparedTelegramCityPostersEvent(offer.canonicalSlug, language)");
    const preview = presentation.slice(presentation.indexOf("export function OfferPreviewCard"), presentation.indexOf("export function OfferDetails"));
    expect(preview).toContain("buildOfferDetailsHref(offer)");
    expect(preview).not.toContain("officialUrl");
    expect(preview).not.toContain("{offer.description}");
    expect(presentation.split("export function OfferDetails")[1]).toContain("href={source}");
  });
});

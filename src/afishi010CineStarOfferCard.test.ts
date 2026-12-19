import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const app = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
const presentation = readFileSync(resolve(process.cwd(), "src/offers/OfferPresentation.tsx"), "utf8");
const styles = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
const viteConfig = readFileSync(resolve(process.cwd(), "vite.config.ts"), "utf8");

describe("AFISHI010 CineStar Kino Days offer card", () => {
  it("scopes the promotion to supported CineStar cities on /offers and expires after the event weekend", () => {
    expect(app).toContain('window.location.pathname.replace(/\\/+$/, "") === "/offers"');
    expect(app).toContain("cineStarKinoDaysOfferByCity[legacyOfferCity]");
    expect(app).toContain('canonicalSlug: "cinestar-kino-days-2026-praha"');
    expect(app).toContain('canonicalSlug: "cinestar-kino-days-2026-ostrava"');
    expect(app).toContain("isCityPostersPromotionActive(cineStarKinoDaysEvent, nowMs)");
    expect(app).toContain("loadCityPostersEventBySlug(slug, language)");
    expect(app).not.toContain("cineStarKinoDaysOfferExpiresAt");
    expect(app.indexOf("legacyOffers={legacyOffers}")).toBeLessThan(app.indexOf("<DiscoverSection title={t.byInterestsSection}"));
  });

  it("keeps the official CineStar facts and city-specific source links", () => {
    expect(app).toContain('https://cinestar.cz/cz/olomouc/akce/kino-dny-v-cinestar');
    expect(app).toContain("price: 100");
    expect(app).toContain("description: cineStarKinoDaysCopy.description");
    expect(app).toContain('venue: "CineStar Praha"');
    expect(app).toContain('venue: "CineStar Ostrava"');
    expect(app).toContain('https://cinestar.cz/cz/praha5/akce/kino-dny-v-cinestar');
    expect(app).toContain('https://cinestar.cz/cz/ostrava/akce/kino-dny-v-cinestar');
    expect(app).toContain("speciální program a slevy na občerstvení");
    expect(presentation).toContain('className="offer-detail-description"');
    expect(presentation).toContain("safeOfferSource(offer.officialUrl)");
  });

  it("uses the dedicated CineStar campaign artwork", () => {
    expect(app).toContain('coverUrl: "/offers/cinestar-kino-days-2026.webp"');
    expect(presentation).toContain('className="offer-promo-media"');
    expect(viteConfig).toContain('publicDir: "images"');
    expect(styles).toContain(".offer-promo-campaign-artwork {");
    expect(styles).toContain("border-radius: 26px;");
  });

  it("reuses the canonical Activity share action in the card top-right", () => {
    expect(presentation).toContain('className="offer-promo-share-action"');
    expect(presentation).toContain("<CardShareAction");
    expect(app).not.toContain("shareCineStarKinoDaysOffer");
    expect(styles).toContain("top:14px; right:14px;");
    expect(styles).toContain("border-radius:999px !important");
  });

  it("provides native copy for all six supported UI languages", () => {
    expect(app).toContain('ru: { title: "Дни кино в CineStar"');
    expect(app).toContain('uk: { title: "Дні кіно в CineStar"');
    expect(app).toContain('cs: { title: "Kino dny v CineStar"');
    expect(app).toContain('en: { title: "Cinema Days at CineStar"');
    expect(app).toContain('pl: { title: "Dni kina w CineStar"');
    expect(app).toContain('sk: { title: "Kino dni v CineStar"');
  });

  it("uses the GO IRL magenta offer treatment without embedding a third-party image asset", () => {
    expect(styles).toContain(".offer-promo-card {");
    expect(styles).toContain("#ff5fa2");
    expect(app).not.toContain("cinestar.cz/cz/olomouc/akce/kino-dny-v-cinestar.jpg");
  });
});

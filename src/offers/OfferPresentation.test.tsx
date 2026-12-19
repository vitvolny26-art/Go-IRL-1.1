import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OfferDetails, OfferPreviewCard, type PublicOffer } from "./OfferPresentation";

const offer: PublicOffer = {
  eventId: "ccc-1", cityId: "olomouc", canonicalSlug: "ccc-olomouc", title: "CCC: −70%",
  description: "Скидка на вторую пару.", startsAt: "2026-12-10T23:00:00Z", endsAt: "2026-12-24T23:00:00Z",
  timezone: "Europe/Prague", coverUrl: "/picture-4x3.jpg", portraitUrl: "/picture-9x16.jpg",
  officialUrl: "https://www.galeriesantovka.cz/akce/ccc/", free: false,
  priceFrom: null, priceTo: null, currency: null,
};
describe("offer card and first-party detail page", () => {
  it("renders only the cover and actions, with an internal details link", () => {
    const html = renderToStaticMarkup(<OfferPreviewCard offer={offer} language="ru" />);
    expect(html).toContain('href="/offers?event=ccc-olomouc&amp;city=olomouc"');
    expect(html).toContain('src="/picture-4x3.jpg"');
    expect(html).not.toContain(offer.description);
    expect(html).not.toContain(offer.officialUrl);
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("24 дек.");
  });
  it("shows the portrait, description, inclusive dates, and original link inside the full page", () => {
    const html = renderToStaticMarkup(<OfferDetails offer={offer} language="ru" />);
    expect(html).toContain('src="/picture-9x16.jpg"');
    expect(html).toContain(offer.description);
    expect(html).toContain("24 дек.");
    expect(html).not.toContain("25 дек.");
    expect(html).toContain('href="' + offer.officialUrl + '"');
    expect(html).toContain("Оригинал акции");
  });
  it("handles legacy landscape-only covers and hides unsafe original links", () => {
    const html = renderToStaticMarkup(<OfferDetails offer={{ ...offer, portraitUrl: null, officialUrl: "javascript:alert(1)" }} language="en" />);
    expect(html).toContain('src="/picture-4x3.jpg"');
    expect(html).not.toContain("Original offer");
  });
});

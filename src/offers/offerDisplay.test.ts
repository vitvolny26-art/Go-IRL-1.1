import { expect, it } from "vitest";
import { formatOfferDates, formatOfferPrice } from "./offerDisplay";

const ccc = { startsAt: "2026-12-10T23:00:00Z", endsAt: "2026-12-24T23:00:00Z", timezone: "Europe/Prague" };
it("displays CCC through December 24 without changing the stored end", () => {
  expect(formatOfferDates(ccc, "en")).toBe("Dec 11 – Dec 24");
});
it("does not truncate a real end time just after midnight or at a daytime cutoff", () => {
  expect(formatOfferDates({ ...ccc, endsAt: "2026-12-24T23:01:00Z" }, "en")).toBe("Dec 11 – Dec 25");
  expect(formatOfferDates({ ...ccc, endsAt: "2026-12-24T19:00:00Z" }, "en")).toBe("Dec 11 – Dec 24");
});
it("does not use unlocalized conditions as price; formats real prices and free offers", () => {
  expect(formatOfferPrice({ free: false, priceFrom: null, priceTo: null, currency: "CZK", ...{ priceConditions: "český popis" } }, "ru")).toBe("");
  expect(formatOfferPrice({ free: false, priceFrom: 129, priceTo: 149, currency: "CZK" }, "ru")).toBe("129–149 CZK");
  expect(formatOfferPrice({ free: true, priceFrom: null, priceTo: null, currency: null }, "ru")).toBe("Бесплатно");
});

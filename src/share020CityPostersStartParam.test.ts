import { describe, expect, it } from "vitest";
import { cityPostersTelegramSlug, cityPostersTelegramTarget } from "./city-posters/events/cityPostersEntryKind";

describe("SHARE020 City Posters Telegram startapp routing", () => {
  it("resolves existing City Posters and Offers tokens to the exact full page", () => {
    expect(cityPostersTelegramSlug("city-poster-burger-street-festival")).toBe("burger-street-festival");
    expect(cityPostersTelegramTarget("burger-street-festival", { vertical: "festivals" })).toBe("/city-posters?detail=burger-street-festival");
    expect(cityPostersTelegramTarget("kino-days", { vertical: "cinema", subcategory: "promotion" })).toBe("/offers?event=kino-days");
    expect(cityPostersTelegramTarget("local-offer", { subcategory: "offer" })).toBe("/offers?event=local-offer");
    expect(cityPostersTelegramTarget("unknown", null)).toBe("/city-posters?detail=unknown");
  });
  it("rejects malformed or external payloads and preserves the published legacy movie slug", () => {
    for (const input of ["city-poster-", "city-poster-../admin", "city-poster-https://evil.test", "services", undefined]) expect(cityPostersTelegramSlug(input)).toBe("");
    expect(cityPostersTelegramSlug("city-poster-cinema-vsichni-fotri-jsou-lotri-cs-olomouc-premiere-vsichni-")).toBe("cinema-vsichni-fotri-jsou-lotri-cs-olomouc-premiere-vsichni-");
  });
});

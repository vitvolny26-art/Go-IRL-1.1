import { describe, expect, it } from "vitest";
import { isCityPostersShareSlug } from "./telegram-share-city-posters.js";

describe("Telegram city poster share slugs", () => {
  it("accepts the exact legacy cinema address without rewriting it", () => {
    expect(isCityPostersShareSlug("cinema-vsichni-fotri-jsou-lotri-cs-olomouc-premiere-vsichni-")).toBe(true);
    expect(isCityPostersShareSlug("cinema-ja-rocky-cs-olomouc-premiere-ja-rocky")).toBe(true);
  });

  it("does not accept arbitrary trailing hyphens or invalid slug input", () => {
    for (const value of ["cinema-another-", "../cinema-vsichni-fotri-jsou-lotri-cs-olomouc-premiere-vsichni-", "cinema--other", "x".repeat(161), null]) {
      expect(isCityPostersShareSlug(value)).toBe(false);
    }
  });
});

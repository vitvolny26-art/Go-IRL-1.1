import { expect, it } from "vitest";
import { resolveOfferPortrait } from "./offer-portrait.js";

const storage = "https://project.supabase.co";
const prefix = storage + "/storage/v1/object/public/city-posters-media/offers/";
it("uses the uploaded CCC-style 9:16 companion without altering the list cover", () => {
  expect(resolveOfferPortrait({}, prefix + "ccc-shoes-olomouc-dec-2026-67120-4x3.jpg", storage))
    .toBe(prefix + "ccc-shoes-olomouc-dec-2026-67120-9x16.jpg");
});
it("prefers explicitly supplied HTTPS portrait metadata", () => {
  const url = prefix + "approved-portrait.webp";
  expect(resolveOfferPortrait({ hero_portrait_url: url }, prefix + "banner-4x3.jpg", storage)).toBe(url);
});
it("does not invent a portrait on third-party hosts or manipulate non-pair filenames", () => {
  expect(resolveOfferPortrait({ hero_portrait_url: "javascript:alert(1)" }, "https://example.com/a-4x3.jpg", storage)).toBeNull();
  expect(resolveOfferPortrait({}, prefix + "generic.jpg", storage)).toBeNull();
});

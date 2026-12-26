import { describe, expect, it } from "vitest";
import { decideExpiryFailure, isPublicationVisible } from "../api/_shared/publication-expiry.js";
describe("DEL000 universal publication expiry", () => {
  it("keeps ambiguous absence open", () => expect(decideExpiryFailure({ attempts: 0, botApiAgeMs: 0, ambiguous: true }).kind).toBe("review"));
  it("uses MTProto after Bot API limit or retries", () => {
    expect(decideExpiryFailure({ attempts: 3, botApiAgeMs: 0, ambiguous: false }).kind).toBe("fallback");
    expect(decideExpiryFailure({ attempts: 0, botApiAgeMs: 48 * 60 * 60_000, ambiguous: false }).kind).toBe("fallback");
  });
  it("hides expired publications", () => {
    expect(isPublicationVisible("2026-12-26T00:00:00.000Z", Date.parse("2026-12-26T01:00:00.000Z"))).toBe(false);
    expect(isPublicationVisible("2026-12-27T00:00:00.000Z", Date.parse("2026-12-26T01:00:00.000Z"))).toBe(true);
  });
});

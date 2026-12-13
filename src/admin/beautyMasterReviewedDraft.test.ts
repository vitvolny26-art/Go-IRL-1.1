import { describe, expect, it } from "vitest";
import {
  buildReviewedDraft,
  requireReviewedRows,
  type ReviewInput,
} from "./beautyMasterReviewedDraft";

const fixture = (draftId = "hair"): ReviewInput => ({
  draftId,
  sourceId: "price-v1",
  sourceName: "price.txt",
  format: "text",
  source: "Стрижка | 550 Kč | 45 мин\nОкрашивание | от 1 200 Kč\nКонсультация | 300",
  profile: {
    publicName: `TEST ${draftId}`,
    profession: "Парикмахер",
    description: "",
    publicLocation: "Olomouc",
    exactAddress: "PRIVATE ADDRESS",
    hours: "",
    contact: "PRIVATE CONTACT",
  },
  decisions: [
    { line: 1, decision: "include" },
    { line: 2, decision: "include" },
    { line: 3, decision: "include" },
  ],
});

describe("review-only master draft", () => {
  it("preserves private source facts without creating a booking payload", () => {
    const result = requireReviewedRows(buildReviewedDraft(fixture()));
    expect(result.profile.description).toBeNull();
    expect(result.profile.exactAddress).toBe("PRIVATE ADDRESS");
    expect(result.services[1].price?.kind).toBe("from");
    expect(result.services[1].durationMinutes).toBeNull();
    expect(result.services[2].price).toBeNull();
    expect(result.services.every((service) =>
      service.disposition === "display-only" && !("priceCzk" in service)
    )).toBe(true);
  });

  it("requires an explicit decision for every source row", () => {
    const input = fixture();
    input.decisions = [];
    const result = buildReviewedDraft(input);
    expect(result.unresolvedLines).toEqual([1, 2, 3]);
    expect(() => requireReviewedRows(result)).toThrow("unreviewed_rows");
  });

  it("supports exclusion and corrections while retaining provenance", () => {
    const excluded = fixture();
    excluded.decisions[2] = { line: 3, decision: "exclude" };
    expect(requireReviewedRows(buildReviewedDraft(excluded)).excludedLines).toEqual([3]);

    const corrected = fixture();
    corrected.decisions[2] = {
      line: 3,
      decision: "include",
      fields: ["Консультация", "300 Kč", "20 мин"],
    };
    const result = requireReviewedRows(buildReviewedDraft(corrected));
    expect(result.services[2].price?.amount).toBe(300);
    expect(result.services[2].source).toBe("Консультация | 300");
  });

  it("keeps local identifiers profile-scoped and stable", () => {
    const first = buildReviewedDraft(fixture());
    const second = buildReviewedDraft(fixture("massage"));
    expect(first.services[0].itemId).not.toBe(second.services[0].itemId);
    expect(first.services[0].itemId).toBe(buildReviewedDraft(fixture()).services[0].itemId);
  });

  it("preserves unknown values for review", () => {
    const result = buildReviewedDraft(fixture());
    expect(result.services[2]).toMatchObject({ price: null, reviewRequired: true });
  });

  it("rejects invalid, duplicate, or foreign review choices", () => {
    const duplicate = fixture();
    duplicate.decisions.push({ line: 1, decision: "exclude" });
    expect(() => buildReviewedDraft(duplicate)).toThrow("invalid_review_choice");

    const foreign = fixture();
    foreign.decisions = [{ line: 999, decision: "include" }];
    expect(() => buildReviewedDraft(foreign)).toThrow("invalid_review_choice");
  });

  it("rejects invalid identities, missing names, controls, and malformed CSV", () => {
    const identity = fixture();
    identity.draftId = "a:b";
    expect(() => buildReviewedDraft(identity)).toThrow("invalid_review_identity");

    const missingName = fixture();
    missingName.profile.publicName = " ";
    expect(() => buildReviewedDraft(missingName)).toThrow("missing_profile_identity");

    const privateControl = fixture();
    privateControl.profile.contact = "\u0000";
    expect(() => buildReviewedDraft(privateControl)).toThrow("invalid_review_text");

    const malformedCsv = fixture();
    malformedCsv.format = "csv-comma";
    malformedCsv.source = "\"bad\na,1 EUR";
    malformedCsv.decisions = [
      { line: 1, decision: "exclude" },
      { line: 2, decision: "exclude" },
    ];
    expect(() => buildReviewedDraft(malformedCsv)).toThrow("malformed_csv_source");
  });

  it("returns an isolated snapshot", () => {
    const original = buildReviewedDraft(fixture());
    const snapshot = requireReviewedRows(original);
    snapshot.services[0].name = "changed";
    expect(original.services[0].name).toBe("Стрижка");
  });

  it("keeps a second profession and range price without coercion", () => {
    const input = fixture("massage");
    input.profile.profession = "Массажист";
    input.source = "Массаж | 25–40 EUR | 60 мин";
    input.decisions = [{ line: 1, decision: "include" }];
    const result = requireReviewedRows(buildReviewedDraft(input));
    expect(result.profile.profession).toBe("Массажист");
    expect(result.services[0].price).toEqual({
      kind: "range",
      amount: 25,
      maximum: 40,
      currency: "EUR",
    });
  });
});

import { describe, expect, it } from "vitest";
import { parseBeautyMasterPriceDraft } from "./beautyMasterPriceDraft";

describe("review-only price draft", () => {
  it("preserves fixed/from/range and explicit currencies and durations", () => {
    const rows = parseBeautyMasterPriceDraft("Стрижка | 550 Kč | 45 мин\nОкрашивание | от 1 200 CZK\nМаникюр; 25–40 EUR; 60 min");
    expect(rows.map((row) => row.price)).toEqual([{kind:"fixed",amount:550,currency:"CZK"},{kind:"from",amount:1200,currency:"CZK"},{kind:"range",amount:25,maximum:40,currency:"EUR"}]);
    expect(rows.map((row) => row.durationMinutes)).toEqual([45,null,60]);
  });
  it("preserves ambiguous input and does not infer fields", () => {
    const rows = parseBeautyMasterPriceDraft("Телефон +420 123 456 789\nСтрижка | 500 | 30–60 min\nМаникюр | от 100-200 Kč\nМассаж | 200–100 Kč");
    expect(rows.every((row) => row.price === null && row.durationMinutes === null && row.issues.length > 0)).toBe(true);
    expect(rows[0].source).toBe("Телефон +420 123 456 789");
  });
  it("does not share state between inputs", () => {
    const second = parseBeautyMasterPriceDraft("Маникюр | 600 Kč");
    const changed = parseBeautyMasterPriceDraft("Стрижка | 700 Kč");
    expect(changed[0].price).toEqual({kind:"fixed",amount:700,currency:"CZK"});
    expect(second[0].price).toEqual({kind:"fixed",amount:600,currency:"CZK"});
  });
});

it("retains CSV provenance and quoted decimal comma", () => {
  const rows = parseBeautyMasterPriceDraft('\ufeff"Стрижка, ""короткая""","25,50 EUR",45 min\r\n\r\nМассаж,30 EUR,60 min', "csv-comma");
  expect(rows[0].name).toBe('Стрижка, "короткая"');
  expect(rows[0].price).toEqual({kind:"fixed",amount:25.5,currency:"EUR"});
  expect(rows[1].line).toBe(3);
});
it("fails closed on multiline CSV and unsafe amounts", () => {
  expect(parseBeautyMasterPriceDraft('"bad\nMassage,25 EUR,60 min', "csv-comma").every(row => row.price === null && row.issues.includes("review_csv_format"))).toBe(true);
  expect(parseBeautyMasterPriceDraft("a | 9007199254740991 EUR")[0].price).toBeNull();
});
it("rejects binary controls and row overflow", () => {
  expect(() => parseBeautyMasterPriceDraft("a\u0000 | 1 EUR")).toThrow();
  expect(() => parseBeautyMasterPriceDraft("a | 1 EUR\n".repeat(501))).toThrow();
});

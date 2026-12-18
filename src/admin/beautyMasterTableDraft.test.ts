import { test } from "vitest";
import assert from "node:assert/strict";
import { parseBeautyMasterPriceDraft, priceDraftFileExtension, type DraftPriceInputFormat } from "./beautyMasterPriceDraft";
import { buildReviewedDraft, requireReviewedRows, type ReviewInput } from "./beautyMasterReviewedDraft";

const input = (source: string, format: DraftPriceInputFormat, draftId = "hair"): ReviewInput => ({
  draftId, sourceId: "sheet-1", sourceName: "test.tsv", source, format,
  profile: { publicName: `TEST ${draftId}`, profession: "TEST", description: "", publicLocation: "Olomouc", exactAddress: "PRIVATE", hours: "", contact: "PRIVATE" },
  decisions: [],
});

test("TSV paste preserves fixed/from/range, missing facts and source lines", () => {
  const rows = parseBeautyMasterPriceDraft("Стрижка\t550 Kč\t45 мин\r\n\r\nОкрашивание\tот 1 200 CZK\nМассаж\t25–40 EUR\t60 min\nКонсультация\t300", "tsv");
  assert.deepEqual(rows.map(r => r.line), [1, 3, 4, 5]);
  assert.deepEqual(rows.map(r => r.price), [{kind:"fixed",amount:550,currency:"CZK"},{kind:"from",amount:1200,currency:"CZK"},{kind:"range",amount:25,maximum:40,currency:"EUR"},null]);
  assert.deepEqual(rows.map(r => r.durationMinutes), [45, null, 60, null]);
  assert.equal(rows[2].source, "Массаж\t25–40 EUR\t60 min");
});

test("explicit TSV header is skipped without renumbering physical lines", () => {
  const rows = parseBeautyMasterPriceDraft("\ufeff\r\nУслуга\tЦена\tДлительность\r\nМассаж\t750 Kč\t30 мин", "tsv-header");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].line, 3);
  assert.equal(rows[0].name, "Массаж");
});

test("both explicit CSV header variants work, including quoted decimal comma", () => {
  const a = parseBeautyMasterPriceDraft('Service,Price,Duration\n"Hair, short","25,50 EUR",45 min', "csv-comma-header");
  const b = parseBeautyMasterPriceDraft("Služba;Cena;Délka\nMasáž;750 Kč;30 min", "csv-semicolon-header");
  assert.equal(a[0].name, "Hair, short");
  assert.equal(a[0].price?.amount, 25.5);
  assert.equal(b[0].price?.amount, 750);
  assert.equal(b[0].line, 2);
});

test("headerless mode never silently drops first record", () => {
  const rows = parseBeautyMasterPriceDraft("Услуга\tЦена\tДлительность\nМассаж\t750 Kč\t30 мин", "tsv");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, "Услуга");
  assert.equal(rows[0].price, null);
});

test("invalid or reordered headers and header-only input fail closed", () => {
  for (const source of ["Massage\t750 Kč\t30 min\nOther\t100 Kč", "Цена\tУслуга\n750 Kč\tМассаж", "Услуга\tЦена", "", "Service\tPrice\tDuration\tNotes\nA\t1 EUR\t1 min\tx"]) {
    assert.throws(() => parseBeautyMasterPriceDraft(source, "tsv-header"), /invalid_price_header/);
  }
});

test("malformed multiline TSV cannot be accepted even with header mode", () => {
  const source = 'Service\tPrice\n"bad\nMassage\t25 EUR';
  assert.ok(parseBeautyMasterPriceDraft(source, "tsv-header").every(row => row.issues.includes("review_csv_format") && row.price === null));
  assert.throws(() => buildReviewedDraft(input(source, "tsv-header")), /malformed_csv_source/);
});

test("quoted tabs and escaped quotes stay inside single TSV fields", () => {
  const rows = parseBeautyMasterPriceDraft('"Hair\tshort ""test"""\t25,50 EUR\t45 min', "tsv");
  assert.equal(rows[0].name, 'Hair\tshort "test"');
  assert.equal(rows[0].price?.amount, 25.5);
});

test("limits allow 500 service rows plus recognized header, not 501", () => {
  const header = "Service\tPrice\n";
  assert.equal(parseBeautyMasterPriceDraft(header + "A\t1 EUR\n".repeat(500), "tsv-header").length, 500);
  assert.throws(() => parseBeautyMasterPriceDraft(header + "A\t1 EUR\n".repeat(501), "tsv-header"), /too_many_price_rows/);
  assert.throws(() => parseBeautyMasterPriceDraft("A\u0000\t1 EUR", "tsv"), /invalid_price_input/);
  assert.throws(() => parseBeautyMasterPriceDraft("A".repeat(256 * 1024 + 1), "tsv"), /invalid_price_input/);
});

test("file extension and parser format are explicit and fail closed on invalid values", () => {
  assert.equal(priceDraftFileExtension("text"), ".txt");
  assert.equal(priceDraftFileExtension("csv-semicolon-header"), ".csv");
  assert.equal(priceDraftFileExtension("tsv-header"), ".tsv");
  assert.throws(() => priceDraftFileExtension("xlsx" as DraftPriceInputFormat), /invalid_price_format/);
  assert.throws(() => parseBeautyMasterPriceDraft("a", "constructor" as DraftPriceInputFormat), /invalid_price_format/);
});

test("review requires all data decisions and rejects a header line decision", () => {
  const a = input("Service\tPrice\nCut\t550 Kč\nOther\t300", "tsv-header");
  assert.deepEqual(buildReviewedDraft(a).unresolvedLines, [2, 3]);
  assert.throws(() => requireReviewedRows(buildReviewedDraft(a)), /unreviewed_rows/);
  a.decisions = [{line:1,decision:"include"}];
  assert.throws(() => buildReviewedDraft(a), /invalid_review_choice/);
  a.decisions = [{line:2,decision:"include"},{line:3,decision:"include"}];
  const reviewed = requireReviewedRows(buildReviewedDraft(a));
  assert.equal(reviewed.services[0].itemId, "hair:sheet-1:2");
  assert.equal(reviewed.services[1].price, null);
  assert.ok(reviewed.services.every(row => row.disposition === "display-only" && !("priceCzk" in row)));
});

test("two local draft identities and corrections remain isolated", () => {
  const a = input("Service\tPrice\nHair\t550 Kč", "tsv-header");
  const b = input("Service\tPrice\nMassage\t25–40 EUR", "tsv-header", "massage");
  a.decisions = [{line:2,decision:"include",fields:["Hair","600 Kč","45 мин"]}];
  b.decisions = [{line:2,decision:"include"}];
  const ar = requireReviewedRows(buildReviewedDraft(a));
  const br = requireReviewedRows(buildReviewedDraft(b));
  assert.notEqual(ar.services[0].itemId, br.services[0].itemId);
  assert.equal(ar.services[0].source, "Hair\t550 Kč");
  assert.equal(ar.services[0].price?.amount, 600);
  assert.equal(br.services[0].price?.amount, 25);
});

test("legacy TXT, CSV and malformed quote behavior remain unchanged", () => {
  assert.equal(parseBeautyMasterPriceDraft("Стрижка | 550 Kč | 45 мин")[0].price?.amount, 550);
  assert.equal(parseBeautyMasterPriceDraft('"A, B","25,50 EUR",45 min', "csv-comma")[0].price?.amount, 25.5);
  assert.equal(parseBeautyMasterPriceDraft("A;25–40 EUR;60 min", "csv-semicolon")[0].price?.kind, "range");
  assert.ok(parseBeautyMasterPriceDraft('"bad\nA,1 EUR', "csv-comma").every(r => r.issues.includes("review_csv_format")));
});

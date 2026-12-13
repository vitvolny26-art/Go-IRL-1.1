/** Review-only input. Never convert these candidates into bookable services implicitly. */
export type DraftPrice =
  | { kind: "fixed" | "from"; amount: number; currency: string }
  | { kind: "range"; amount: number; maximum: number; currency: string };
export type DraftPriceRow = {
  source: string;
  line: number;
  name: string | null;
  price: DraftPrice | null;
  durationMinutes: number | null;
  issues: string[];
};
export type DraftPriceInputFormat = "text" | "csv-comma" | "csv-semicolon";
export const maxPriceDraftBytes = 256 * 1024;
export const maxPriceDraftRows = 500;
const currencyCodes: Record<string, string> = { "kč": "CZK", czk: "CZK", "€": "EUR", eur: "EUR", uah: "UAH", "грн": "UAH", "₴": "UAH", pln: "PLN", "zł": "PLN", usd: "USD", gbp: "GBP" };
const amount = String.raw`(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[,.]\d{1,2})?`;
const currency = String.raw`(?:CZK|Kč|EUR|€|UAH|грн|₴|PLN|zł|USD|GBP)`;
const expression = new RegExp(`^(?:(от|від|od|from)\\s+)?(${amount})(?:\\s*[-–—]\\s*(${amount}))?\\s*(${currency})$`, "iu");
const duration = /^(\d+)\s*(?:мин(?:ут)?|хв(?:илин)?|min(?:utes)?|minut)$/iu;
const hasDisallowedControl = (value: string) =>
  Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return (code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31);
  });
const readAmount = (s: string) => {
  const [whole, fraction = ""] = s.replace(/[ \u00a0\u202f]/gu, "").replace(",", ".").split(".");
  const minor = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor / 100 : NaN;
};

/** A strict single-record CSV reader. Multiline or malformed quoting remains a review error. */
function csvFields(source: string, separator: string): string[] | null {
  const fields: string[] = [];
  let field = "";
  let state: "start" | "plain" | "quoted" | "closed" = "start";
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (state === "quoted") {
      if (ch === '"') {
        if (source[i + 1] === '"') { field += '"'; i++; }
        else state = "closed";
      } else field += ch;
    } else if (ch === separator) {
      fields.push(field.trim()); field = ""; state = "start";
    } else if (state === "closed") {
      if (ch !== " " && ch !== "\t") return null;
    } else if (ch === '"') {
      if (state !== "start") return null;
      state = "quoted";
    } else {
      field += ch;
      if (ch !== " " && ch !== "\t") state = "plain";
    }
  }
  if (state === "quoted") return null;
  fields.push(field.trim());
  return fields;
}
export function parseBeautyMasterPriceFields(parts: string[], source: string, line: number): DraftPriceRow {
  const issues: string[] = [];
  const name = parts.length >= 2 && parts[0]?.trim() ? parts[0].trim() : null;
  if (!name || parts.length > 3) return { source, line, name: null, price: null, durationMinutes: null, issues: ["review_row_format"] };
  let price: DraftPrice | null = null;
  const match = expression.exec(parts[1].trim());
  if (match) {
    const [, from, lower, upper, unit] = match;
    const value = readAmount(lower);
    const max = upper === undefined ? undefined : readAmount(upper);
    const code = currencyCodes[unit.toLowerCase()];
    if (Number.isFinite(value) && value >= 0 && code && !(from && max !== undefined) && (max === undefined || (Number.isFinite(max) && max > value))) {
      price = max === undefined ? { kind: from ? "from" : "fixed", amount: value, currency: code } : { kind: "range", amount: value, maximum: max, currency: code };
    }
  }
  if (!price) issues.push("review_price");
  let durationMinutes: number | null = null;
  if (parts[2]?.trim()) {
    const matched = duration.exec(parts[2].trim());
    const minutes = matched ? Number(matched[1]) : NaN;
    if (Number.isSafeInteger(minutes) && minutes > 0) durationMinutes = minutes;
    else issues.push("review_duration");
  } else issues.push("duration_missing");
  return { source, line, name, price, durationMinutes, issues };
}

/** Format is selected explicitly; no guessing a delimiter, currency or duration. */
export function parseBeautyMasterPriceDraft(input: string, format: DraftPriceInputFormat = "text"): DraftPriceRow[] {
  if (new TextEncoder().encode(input).length > maxPriceDraftBytes || hasDisallowedControl(input)) throw new Error("invalid_price_input");
  const lines = input.replace(/^\uFEFF/u, "").split(/\r\n|\n|\r/u).map((source, i) => ({source, line:i+1})).filter(({source}) => source.trim());
  if (lines.length > maxPriceDraftRows) throw new Error("too_many_price_rows");
  let malformedCsv = false;
  const rows = lines.map(({source, line}) => {
    const fields = format === "text" ? source.split(/[|;]/u).map(part => part.trim()) : csvFields(source, format === "csv-comma" ? "," : ";");
    if (!fields) malformedCsv = true;
    return parseBeautyMasterPriceFields(fields ?? [], source, line);
  });
  // Fail closed on multiline/malformed CSV: continuation lines may otherwise look like independent services.
  if (malformedCsv) return lines.map(({source,line}) => ({source,line,name:null,price:null,durationMinutes:null,issues:["review_csv_format"]}));
  return rows;
}

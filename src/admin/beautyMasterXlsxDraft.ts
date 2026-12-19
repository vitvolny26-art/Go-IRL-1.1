import { maxPriceDraftBytes, maxPriceDraftRows, parseBeautyMasterPriceDraft } from "./beautyMasterPriceDraft";

// Restricted, local-only OOXML reader. No formula evaluation, network, archive extraction
// to disk, external relationships, or implicit conversion to booking data.
export const maxBeautyXlsxBytes = 2 * 1024 * 1024;
const maxEntryBytes = 2 * 1024 * 1024;
const maxTotalBytes = 8 * 1024 * 1024;
const maxEntries = 64;
const maxPhysicalRow = 2000;
const mainNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relNs = "http://schemas.openxmlformats.org/package/2006/relationships";
const officeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const contentNs = "http://schemas.openxmlformats.org/package/2006/content-types";
const fail = (code: string): never => { throw new Error(code); };
const invalid = () => fail("invalid_xlsx");
const unsupported = () => fail("unsupported_xlsx");
const limit = () => fail("xlsx_limit");
const decoder = new TextDecoder("utf-8", { fatal: true });

export function validateBeautyXlsxFile(file: Pick<File, "name" | "size" | "type">): void {
  if (!/\.xlsx$/iu.test(file.name) || (file.type !== "" && file.type !== "application/octet-stream" && file.type !== "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) unsupported();
  if (!Number.isSafeInteger(file.size) || file.size < 22 || file.size > maxBeautyXlsxBytes) limit();
}

type Entry = { method: number; crc: number; compressed: number; size: number; start: number; end: number };
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function openZip(buffer: ArrayBuffer) {
  if (buffer.byteLength < 22 || buffer.byteLength > maxBeautyXlsxBytes) limit();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const u16 = (p: number) => view.getUint16(p, true);
  const u32 = (p: number) => view.getUint32(p, true);
  // Accept one ordinary ZIP archive, not a self-extracting/multidisk/ZIP64 archive.
  if (u32(0) !== 0x04034b50) invalid();
  let eocd = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--) {
    if (u32(p) === 0x06054b50 && p + 22 + u16(p + 20) === bytes.length) { eocd = p; break; }
  }
  if (eocd < 0) invalid();
  const count = u16(eocd + 10), centralSize = u32(eocd + 12), central = u32(eocd + 16);
  if (u16(eocd + 4) || u16(eocd + 6) || u16(eocd + 8) !== count || count === 0 || count === 0xffff || central + centralSize !== eocd) invalid();
  if (count > maxEntries) limit();
  const entries = new Map<string, Entry>();
  const ranges: Array<[number, number]> = [];
  let p = central, total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > eocd || u32(p) !== 0x02014b50) invalid();
    const flags = u16(p + 8), method = u16(p + 10), crc = u32(p + 16), compressed = u32(p + 20), size = u32(p + 24);
    const nameLen = u16(p + 28), extraLen = u16(p + 30), commentLen = u16(p + 32), local = u32(p + 42);
    const next = p + 46 + nameLen + extraLen + commentLen;
    if (!nameLen || next > eocd || u16(p + 34) !== 0 || (flags & ~0x080e) !== 0 || (method !== 0 && method !== 8)) unsupported();
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    // XLSX parts use package-relative names; no traversal, alternate separators or duplicates.
    if (!/^[A-Za-z0-9_.[\] /-]+$/u.test(name) || name.startsWith("/") || name.split("/").some(part => !part || part === "." || part === "..") || entries.has(name)) invalid();
    if (/vbaProject|externalLinks|embeddings|activeX|customUI|macrosheets|dialogsheets/i.test(name)) unsupported();
    if (size > maxEntryBytes || compressed > maxBeautyXlsxBytes || (total += size) > maxTotalBytes) limit();
    if (method === 0 && size !== compressed) invalid();
    if (local + 30 > central || u32(local) !== 0x04034b50 || u16(local + 6) !== flags || u16(local + 8) !== method) invalid();
    const localNameLen = u16(local + 26), localExtra = u16(local + 28);
    const start = local + 30 + localNameLen + localExtra, end = start + compressed;
    if (end > central || localNameLen !== nameLen || decoder.decode(bytes.subarray(local + 30, local + 30 + localNameLen)) !== name) invalid();
    if (!(flags & 8) && (u32(local + 14) !== crc || u32(local + 18) !== compressed || u32(local + 22) !== size)) invalid();
    // Descriptor, if present, must agree with the central directory; reject ZIP64 descriptors.
    let recordEnd = end;
    if (flags & 8) {
      if (recordEnd + 12 > central) invalid();
      if (u32(recordEnd) === 0x08074b50) recordEnd += 4;
      if (recordEnd + 12 > central || u32(recordEnd) !== crc || u32(recordEnd + 4) !== compressed || u32(recordEnd + 8) !== size) invalid();
      recordEnd += 12;
    }
    ranges.push([local, recordEnd]);
    entries.set(name, {method, crc, compressed, size, start, end});
    p = next;
  }
  if (p !== eocd) invalid();
  ranges.sort((a,b) => a[0] - b[0]);
  if (ranges[0]?.[0] !== 0 || ranges.some((r,i) => i > 0 && r[0] < ranges[i-1][1])) invalid();
  return {
    async text(name: string): Promise<string> {
      const entry = entries.get(name);
      if (!entry) return invalid();
      const input = bytes.slice(entry.start, entry.end);
      let output: Uint8Array;
      if (entry.method === 0) output = input;
      else {
        if (typeof DecompressionStream !== "function") return unsupported();
        const stream = new Blob([input]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const reader = stream.getReader();
        output = new Uint8Array(entry.size);
        let position = 0;
        try {
          while (true) {
            const {value,done} = await reader.read();
            if (done) break;
            if (position + value.length > output.length) limit();
            output.set(value, position); position += value.length;
          }
          if (position !== output.length) invalid();
        } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
      }
      if (output.length !== entry.size || crc32(output) !== entry.crc) invalid();
      return decoder.decode(output);
    },
  };
}

const children = (el: Element, name: string, ns = mainNs) => Array.from(el.children).filter(child => child.localName === name && child.namespaceURI === ns);
function one(el: Element, name: string, ns = mainNs): Element {
  const found = children(el, name, ns);
  return found.length === 1 ? found[0] : invalid();
}
function xml(text: string, localName: string, ns: string): Element {
  if (/<!\s*(?:DOCTYPE|ENTITY)/iu.test(text)) unsupported();
  if (typeof DOMParser === "undefined") return unsupported();
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length || doc.doctype || doc.documentElement.localName !== localName || doc.documentElement.namespaceURI !== ns) invalid();
  return doc.documentElement;
}
function relationships(root: Element) {
  const map = new Map<string, {type:string; target:string}>();
  for (const rel of Array.from(root.children)) {
    if (rel.localName !== "Relationship" || rel.namespaceURI !== relNs || (rel.getAttribute("TargetMode") ?? "Internal") !== "Internal") unsupported();
    const id = rel.getAttribute("Id") ?? "", type = rel.getAttribute("Type") ?? "", target = rel.getAttribute("Target") ?? "";
    if (!id || map.has(id) || !type || !target || /externalLink|oleObject|package|vbaProject/i.test(type.split("/").at(-1) ?? "")) invalid();
    map.set(id, {type,target});
  }
  return map;
}
function packagePath(target: string, base: string): string {
  const path = target.startsWith("/") ? target.slice(1) : base + target;
  if (!/^[A-Za-z0-9_.[\] /-]+$/u.test(path) || path.split("/").some(p => !p || p === "." || p === "..")) return invalid();
  return path;
}
function plainText(el: Element): string {
  if (el.children.length) unsupported();
  return el.textContent ?? "";
}
function stringValue(el: Element): string {
  const direct = children(el,"t");
  const runs = children(el,"r");
  if (direct.length === 1 && el.children.length === 1) return plainText(direct[0]);
  if (!direct.length && runs.length && runs.length === el.children.length) {
    return runs.map(run => {
      if (Array.from(run.children).some(child => child.namespaceURI !== mainNs || !["rPr","t"].includes(child.localName))) unsupported();
      return plainText(one(run,"t"));
    }).join("");
  }
  return unsupported();
}
function cellValue(cell: Element, shared: string[]): string {
  if (children(cell,"f").length || cell.getAttribute("cm") || cell.getAttribute("vm")) return fail("xlsx_formula_or_metadata");
  const type = cell.getAttribute("t") ?? "n";
  const values = children(cell,"v");
  if (type === "inlineStr") {
    if (cell.children.length !== 1) return unsupported();
    return stringValue(one(cell,"is"));
  }
  if (values.length === 0 && type === "n" && cell.children.length === 0) return "";
  if (values.length !== 1 || cell.children.length !== 1) return unsupported();
  const raw = plainText(values[0]);
  if (type === "s") {
    if (!/^\d{1,8}$/u.test(raw) || Number(raw) >= shared.length) return invalid();
    return shared[Number(raw)];
  }
  if (type === "n" && /^-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/u.test(raw)) return raw;
  // Date, boolean, error and cached-formula strings are not supported as factual imports.
  return unsupported();
}
const quoteTsv = (s: string) => `"${s.replace(/"/gu,'""')}"`;

/** Read a simple one-sheet XLSX as review-only TSV, preserving physical worksheet row numbers. */
export async function readBeautyMasterXlsx(buffer: ArrayBuffer, withHeader: boolean): Promise<{text:string; sheetName:string}> {
  const zip = openZip(buffer);
  const ct = xml(await zip.text("[Content_Types].xml"),"Types",contentNs);
  const overrides = children(ct,"Override",contentNs);
  if (overrides.filter(o => o.getAttribute("PartName") === "/xl/workbook.xml" && o.getAttribute("ContentType") === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml").length !== 1) unsupported();
  const rootRels = relationships(xml(await zip.text("_rels/.rels"),"Relationships",relNs));
  const main = Array.from(rootRels.values()).filter(r => r.type === `${officeRel}/officeDocument`);
  if (main.length !== 1 || packagePath(main[0].target,"") !== "xl/workbook.xml") unsupported();
  const workbook = xml(await zip.text("xl/workbook.xml"),"workbook",mainNs);
  if (children(workbook,"externalReferences").length || children(workbook,"definedNames").some(e => e.children.length > 0)) unsupported();
  const sheets = children(one(workbook,"sheets"),"sheet");
  if (sheets.length !== 1 || (sheets[0].getAttribute("state") ?? "visible") !== "visible") return fail("xlsx_single_visible_sheet_required");
  const sheetName = sheets[0].getAttribute("name") ?? "";
  // eslint-disable-next-line no-control-regex
  if (!sheetName.trim() || sheetName.length > 31 || /[\u0000-\u001f\u007f]/u.test(sheetName)) invalid();
  const wbRels = relationships(xml(await zip.text("xl/_rels/workbook.xml.rels"),"Relationships",relNs));
  const sheet = wbRels.get(sheets[0].getAttributeNS(officeRel,"id") ?? "");
  if (!sheet || sheet.type !== `${officeRel}/worksheet`) return invalid();
  const sheetPath = packagePath(sheet.target,"xl/");
  if (!/^xl\/worksheets\/[^/]+\.xml$/u.test(sheetPath)) unsupported();
  const sharedRels = Array.from(wbRels.values()).filter(r => r.type === `${officeRel}/sharedStrings`);
  if (sharedRels.length > 1) invalid();
  const shared = sharedRels.length === 1 ? children(xml(await zip.text(packagePath(sharedRels[0].target,"xl/")),"sst",mainNs),"si").map(stringValue) : [];
  if (shared.length > 10000) limit();
  const ws = xml(await zip.text(sheetPath),"worksheet",mainNs);
  if (["mergeCells","hyperlinks","drawing","legacyDrawing","oleObjects","controls","tableParts","extLst"].some(n => children(ws,n).length)) unsupported();
  if (children(ws,"cols").some(cols => children(cols,"col").some(c => ["1","true"].includes(c.getAttribute("hidden") ?? "")))) unsupported();
  const data = one(ws,"sheetData");
  const lines: string[] = [];
  let previousRow = 0, nonemptyRows = 0, encodedBytes = 0;
  const encoder = new TextEncoder();
  for (const row of Array.from(data.children)) {
    if (row.localName !== "row" || row.namespaceURI !== mainNs || ["1","true"].includes(row.getAttribute("hidden") ?? "")) unsupported();
    const rawRow = row.getAttribute("r") ?? "";
    if (!/^[1-9]\d{0,6}$/u.test(rawRow)) invalid();
    const rowNumber = Number(rawRow);
    if (rowNumber > maxPhysicalRow) limit();
    if (rowNumber <= previousRow) invalid();
    previousRow = rowNumber;
    const fields = ["","",""];
    const seen = new Set<string>();
    for (const cell of Array.from(row.children)) {
      if (cell.localName !== "c" || cell.namespaceURI !== mainNs) unsupported();
      const address = cell.getAttribute("r") ?? "";
      const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/u.exec(address);
      if (!match || Number(match[2]) !== rowNumber || seen.has(address)) invalid();
      seen.add(address);
      const value = cellValue(cell,shared);
      // eslint-disable-next-line no-control-regex
      if (value.length > 2000 || /_x[0-9a-f]{4}_/iu.test(value) || /[\r\n\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) unsupported();
      const col = ["A","B","C"].indexOf(match![1]);
      if (col < 0) { if (value.trim()) unsupported(); }
      else fields[col] = value;
    }
    if (!fields.some(f => f.trim())) continue;
    if (++nonemptyRows > maxPriceDraftRows + (withHeader ? 1 : 0)) fail("too_many_price_rows");
    const record = (fields[2].trim() ? fields : fields.slice(0,2)).map(quoteTsv).join("\t");
    encodedBytes += encoder.encode(record).length + rowNumber - lines.length - (lines.length === 0 ? 1 : 0);
    if (encodedBytes > maxPriceDraftBytes) limit();
    while (lines.length < rowNumber - 1) lines.push("");
    lines.push(record);
  }
  const text = lines.join("\n");
  if (new TextEncoder().encode(text).length > maxPriceDraftBytes) limit();
  const rows = parseBeautyMasterPriceDraft(text, withHeader ? "tsv-header" : "tsv");
  if (!rows.length || rows.some(row => row.issues.includes("review_csv_format"))) invalid();
  return {text,sheetName};
}

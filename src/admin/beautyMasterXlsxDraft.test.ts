import { test } from "vitest";
import assert from "node:assert/strict";
import { maxBeautyXlsxBytes, readBeautyMasterXlsx, validateBeautyXlsxFile } from "./beautyMasterXlsxDraft";

// Node-side checks for the archive/file boundary. Positive XML/deflate compatibility
// is exercised separately in a real browser, not simulated as DOM support in Node.
function file(name = "prices.xlsx", size = 1024, type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
  return {name,size,type};
}
function zipEntry(name: string): ArrayBuffer {
  const n = new TextEncoder().encode(name);
  // One empty stored member, valid local + central record. No XLSX parts.
  const localSize = 30 + n.length, centralSize = 46 + n.length;
  const out = new ArrayBuffer(localSize + centralSize + 22);
  const bytes = new Uint8Array(out), v = new DataView(out);
  v.setUint32(0,0x04034b50,true); v.setUint16(26,n.length,true); bytes.set(n,30);
  v.setUint32(localSize,0x02014b50,true); v.setUint16(localSize+28,n.length,true); bytes.set(n,localSize+46);
  const end=localSize+centralSize;
  v.setUint32(end,0x06054b50,true); v.setUint16(end+8,1,true);v.setUint16(end+10,1,true);v.setUint32(end+12,centralSize,true);v.setUint32(end+16,localSize,true);
  return out;
}

test("only explicit XLSX filename, allowed MIME and bounded bytes", () => {
  validateBeautyXlsxFile(file());
  validateBeautyXlsxFile(file("PRICES.XLSX",maxBeautyXlsxBytes,""));
  validateBeautyXlsxFile(file("prices.xlsx",22,"application/octet-stream"));
  for (const bad of [file("prices.xls"),file("prices.xlsm"),file("prices.xlsx",1024,"image/png"),file("prices.xlsx.pdf")]) {
    assert.throws(() => validateBeautyXlsxFile(bad), /unsupported_xlsx/);
  }
  for (const size of [0,21,maxBeautyXlsxBytes+1,NaN,Infinity,-1,22.5]) {
    assert.throws(() => validateBeautyXlsxFile(file("prices.xlsx",size)), /xlsx_limit/);
  }
});

test("rejects spoofed text, truncated archive and oversized direct buffer", async () => {
  await assert.rejects(readBeautyMasterXlsx(new Uint8Array(22).buffer,false), /invalid_xlsx/);
  await assert.rejects(readBeautyMasterXlsx(new ArrayBuffer(21),false), /xlsx_limit/);
  await assert.rejects(readBeautyMasterXlsx(new ArrayBuffer(maxBeautyXlsxBytes+1),false), /xlsx_limit/);
  await assert.rejects(readBeautyMasterXlsx(zipEntry("file.xml").slice(0,-1),false), /invalid_xlsx/);
});

test("ZIP paths, executable/embedded parts and missing workbook fail closed", async () => {
  for (const path of ["../sheet.xml","xl/../sheet.xml","/sheet.xml","xl\\sheet.xml","xl//sheet.xml"]) {
    await assert.rejects(readBeautyMasterXlsx(zipEntry(path),false), /invalid_xlsx/);
  }
  for (const path of ["xl/vbaProject.bin","xl/externalLinks/externalLink1.xml","xl/embeddings/object.bin"]) {
    await assert.rejects(readBeautyMasterXlsx(zipEntry(path),false), /unsupported_xlsx/);
  }
  await assert.rejects(readBeautyMasterXlsx(zipEntry("file.xml"),false), /invalid_xlsx/);
});

test("ZIP rejects encrypted, multidisk and ZIP64-size members before decoding", async () => {
  const encrypted = zipEntry("file.xml");
  const n = "file.xml".length, c=30+n;
  new DataView(encrypted).setUint16(6,1,true);new DataView(encrypted).setUint16(c+8,1,true);
  await assert.rejects(readBeautyMasterXlsx(encrypted,false), /unsupported_xlsx/);
  const multi = zipEntry("file.xml"); new DataView(multi).setUint16(multi.byteLength-18,1,true);
  await assert.rejects(readBeautyMasterXlsx(multi,false), /invalid_xlsx/);
  const huge = zipEntry("file.xml"); new DataView(huge).setUint32(c+24,0xffffffff,true);
  await assert.rejects(readBeautyMasterXlsx(huge,false), /xlsx_limit/);
});

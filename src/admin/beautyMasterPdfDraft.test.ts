import { describe, expect, it } from "vitest";
import { inspectPdfMaterial, maxPdfBytes, preparePdfPage } from "./beautyMasterPdfDraft";

const pdf = (name = "prices.pdf", type = "application/pdf", body = "%PDF-1.7\n") =>
  new File([body], name, {type});

describe("private PDF material intake", () => {
  it("accepts a bounded PDF header without parsing or executing the document", async () => {
    await expect(inspectPdfMaterial(pdf())).resolves.toBe("prices.pdf");
    await expect(inspectPdfMaterial(pdf("PRICE.PDF", ""))).resolves.toBe("PRICE.PDF");
    await expect(inspectPdfMaterial(pdf("prices.pdf", "application/pdf", "%PDF-2.0\n"))).resolves.toBe("prices.pdf");
  });

  it("rejects spoofed names, MIME, headers and unsafe sizes", async () => {
    for (const file of [
      pdf("prices.pdf.exe"),
      pdf("prices.pdf", "text/plain"),
      pdf("prices.pdf", "application/pdf", "<script>"),
      pdf("../prices.pdf"),
      pdf("bad\u0000.pdf"),
    ]) await expect(inspectPdfMaterial(file)).rejects.toThrow("pdf_invalid");
    await expect(inspectPdfMaterial(new File([new Uint8Array(maxPdfBytes + 1)], "prices.pdf", {type:"application/pdf"}))).rejects.toThrow("pdf_invalid");
  });

  it("keeps page provenance and requires explicit parseable copied text", () => {
    expect(preparePdfPage("prices.pdf", 3, "Haircut | 500 CZK | 45 min")).toEqual({
      text: "Haircut | 500 CZK | 45 min",
      raw: "Haircut | 500 CZK | 45 min",
      sourceName: "PDF: prices.pdf · страница 3",
    });
    expect(() => preparePdfPage("prices.pdf", 0, "Haircut | 500 CZK")).toThrow("pdf_source_invalid");
    expect(() => preparePdfPage("prices.pdf", 1, "   ")).toThrow();
  });
});

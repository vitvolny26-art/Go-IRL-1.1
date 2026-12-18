import { preparePhotoOcr } from './beautyMasterPhotoOcr';
export const maxPdfBytes = 8 * 1024 * 1024;
const validPdfName = (name: string) => /\.pdf$/iu.test(name) && name.length <= 200
  // eslint-disable-next-line no-control-regex
  && !/[\\/\u0000-\u001f\u007f]/u.test(name) && name !== ".pdf" && name !== "..pdf";
// Intake only: no PDF execution, rendering, or claim of structural validation.
export async function inspectPdfMaterial(file: File): Promise<string> {
  if (!validPdfName(file.name) || (file.type && file.type !== 'application/pdf') || file.size < 8 || file.size > maxPdfBytes) throw Error('pdf_invalid');
  const header = new TextDecoder().decode(await file.slice(0,8).arrayBuffer());
  if (!/^%PDF-(?:1\.[0-7]|2\.0)$/u.test(header)) throw Error('pdf_invalid');
  return file.name;
}
export function preparePdfPage(name: string, page: number, copiedText: string) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || !validPdfName(name)) throw Error('pdf_source_invalid');
  return {...preparePhotoOcr([{rawValue:copiedText}]), sourceName:`PDF: ${name} · страница ${page}`};
}

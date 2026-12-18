import { maxPriceDraftBytes, maxPriceDraftRows, parseBeautyMasterPriceFields } from './beautyMasterPriceDraft';
import type { LocalPhoto } from './beautyMasterPhotoDraft';

type Detector = { detect(image: ImageBitmap): Promise<readonly {rawValue: string}[]> };
type DetectorConstructor = new () => Detector;
export function nativePhotoDetector(): DetectorConstructor | undefined {
  return (globalThis as typeof globalThis & {TextDetector?: DetectorConstructor}).TextDetector;
}
// Never infer currency or duration; keep unmatched lines for explicit review.
export function preparePhotoOcr(blocks: readonly {rawValue:string}[]): {raw:string; text:string} {
  const raw = blocks.map(block => block.rawValue).join('\n').replace(/\r\n?/g,'\n');
  // eslint-disable-next-line no-control-regex
  if (!raw.trim() || new TextEncoder().encode(raw).length > maxPriceDraftBytes || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(raw)) throw Error('ocr_invalid');
  const lines = raw.split('\n');
  if (lines.length > maxPriceDraftRows) throw Error('ocr_limit');
  const text = lines.map(line => {
    const s = line.trim();
    if (!s || s.includes('|')) return s;
    const match = /^(.*?)\s+((?:(?:от|від|od|from)\s+)?\d[\d ,.\u00a0\u202f–—-]*\s*(?:CZK|Kč|EUR|€|UAH|грн|₴|PLN|zł|USD|GBP))(?:\s+(\d+\s*(?:мин(?:ут)?|хв(?:илин)?|min(?:utes)?|minut)))?$/iu.exec(s);
    if (!match || !match[1].trim()) return s;
    const fields = [match[1],match[2],match[3] ?? ''];
    return parseBeautyMasterPriceFields(fields,s,1).price ? fields.join(' | ') : s;
  }).join('\n');
  if (new TextEncoder().encode(text).length > maxPriceDraftBytes) throw Error('ocr_limit');
  return {raw,text};
}
export async function recognizePhoto(photo: LocalPhoto, draftId:string): Promise<{raw:string;text:string}> {
  if (photo.draftId !== draftId) throw Error('ocr_wrong_draft');
  const Constructor = nativePhotoDetector();
  if (!Constructor) throw Error('ocr_unavailable');
  const bitmap = await createImageBitmap(photo.preview);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const blocks = await Promise.race([new Constructor().detect(bitmap), new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('ocr_timeout')),15000);})]);
    return preparePhotoOcr(blocks);
  } finally { if(timer!==undefined) clearTimeout(timer); bitmap.close(); }
}

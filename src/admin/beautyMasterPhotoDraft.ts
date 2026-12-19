/** Local review materials only. No storage, OCR, network or publication. */
export const maxPhotoBytes = 8 * 1024 * 1024;
export const maxPhotoTotalBytes = 24 * 1024 * 1024;
export const maxPhotoCount = 5;
const maxPixels = 24_000_000;
const maxDimension = 8192;
const previewDimension = 1600;
const photoTypes = {"image/jpeg": /\.jpe?g$/iu, "image/png": /\.png$/iu, "image/webp": /\.webp$/iu} as const;
export type PhotoType = keyof typeof photoTypes;
export type PhotoMetadata = {id: string; draftId: string; name: string; type: PhotoType; bytes: number; width: number; height: number};
export type LocalPhoto = PhotoMetadata & {preview: Blob; gallery: boolean};
export type PhotoReview = {id: string; draftId: string; name: string; type: PhotoType; bytes: number; width: number; height: number; gallery: boolean};
const invalid = (): never => { throw Error("invalid_photo"); };
const identity = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/u;
function dimensions(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > maxDimension || height > maxDimension || width * height > maxPixels) invalid();
  return {width, height};
}
export function validatePhotoFile(file: Pick<File, "name" | "type" | "size">, existing: readonly Pick<PhotoMetadata, "bytes">[]) {
  // eslint-disable-next-line no-control-regex
  if (!Object.hasOwn(photoTypes, file.type) || !photoTypes[file.type as PhotoType].test(file.name) || !file.name.trim() || file.name.length > 200 || /[\u0000-\u001f\u007f/\\]/u.test(file.name)) invalid();
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxPhotoBytes || existing.length >= maxPhotoCount || existing.reduce((sum, p) => sum + p.bytes, 0) + file.size > maxPhotoTotalBytes) throw Error("photo_limit");
}
const ascii = (bytes: Uint8Array, offset: number, text: string) => [...text].every((char, i) => bytes[offset+i] === char.charCodeAt(0));
/** Bounded header checks precede native decoding, limiting compressed-image dimensions. */
export function inspectPhotoBytes(buffer: ArrayBuffer, type: PhotoType) {
  const b = new Uint8Array(buffer);
  const v = new DataView(buffer);
  if (!b.length || b.length > maxPhotoBytes) invalid();
  if (type === "image/png") {
    if (b.length < 45 || ![137,80,78,71,13,10,26,10].every((n,i) => b[i] === n) || v.getUint32(8) !== 13 || !ascii(b,12,"IHDR")) invalid();
    const size = dimensions(v.getUint32(16),v.getUint32(20));
    let pos = 8;
    let imageData = false;
    while (pos + 12 <= b.length) {
      const length = v.getUint32(pos);
      const end = pos + 12 + length;
      if (end > b.length || ascii(b,pos+4,"acTL") || ascii(b,pos+4,"fcTL") || ascii(b,pos+4,"fdAT")) invalid();
      if (ascii(b,pos+4,"IDAT")) imageData = true;
      if (ascii(b,pos+4,"IEND")) {
        if (length !== 0 || end !== b.length || !imageData) invalid();
        return size;
      }
      pos = end;
    }
    return invalid();
  }
  if (type === "image/jpeg") {
    if (b.length < 12 || b[0] !== 255 || b[1] !== 216 || b[b.length-2] !== 255 || b[b.length-1] !== 217) invalid();
    let pos = 2;
    let size: {width:number; height:number} | undefined;
    while (pos < b.length) {
      if (b[pos++] !== 255) invalid();
      while (b[pos] === 255) pos++;
      const marker = b[pos++];
      if (pos + 2 > b.length || marker === 0 || marker === 216 || marker === 217) invalid();
      const length = v.getUint16(pos);
      if (length < 2 || pos + length > b.length) invalid();
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (size || length < 8) invalid();
        size = dimensions(v.getUint16(pos+5),v.getUint16(pos+3));
      }
      if (marker === 0xda) return size ?? invalid();
      pos += length;
    }
    return invalid();
  }
  if (type === "image/webp") {
    if (b.length < 20 || !ascii(b,0,"RIFF") || !ascii(b,8,"WEBP") || v.getUint32(4,true)+8 !== b.length) invalid();
    let pos = 12;
    let canvasSize: {width:number; height:number} | undefined;
    let imageSize: {width:number; height:number} | undefined;
    while (pos + 8 <= b.length) {
      const length = v.getUint32(pos+4,true);
      const start = pos + 8;
      const end = start + length + (length % 2);
      if (end > b.length || ascii(b,pos,"ANIM") || ascii(b,pos,"ANMF")) invalid();
      if (ascii(b,pos,"VP8X")) {
        if (canvasSize || pos !== 12 || length !== 10 || (b[start] & 2)) invalid();
        canvasSize = dimensions(1 + b[start+4]+256*b[start+5]+65536*b[start+6], 1+b[start+7]+256*b[start+8]+65536*b[start+9]);
      } else if (ascii(b,pos,"VP8 ")) {
        if (imageSize || length < 10 || (b[start]&1) || ![157,1,42].every((n,i)=>b[start+3+i]===n)) invalid();
        imageSize = dimensions(v.getUint16(start+6,true)&0x3fff,v.getUint16(start+8,true)&0x3fff);
      } else if (ascii(b,pos,"VP8L")) {
        if (imageSize || length < 5 || b[start] !== 47) invalid();
        const bits = v.getUint32(start+1,true);
        imageSize = dimensions(1+(bits&0x3fff),1+((bits>>>14)&0x3fff));
      }
      pos = end;
    }
    if (pos !== b.length || !imageSize || (canvasSize && (canvasSize.width !== imageSize.width || canvasSize.height !== imageSize.height))) return invalid();
    return imageSize;
  }
  return invalid();
}
/** Decode and re-encode only the local preview. Original bytes and EXIF aren't retained. */
export async function readLocalPhoto(file: File, draftId: string, existing: readonly LocalPhoto[], id: string = crypto.randomUUID()): Promise<LocalPhoto> {
  validatePhotoFile(file,existing);
  if (!identity.test(id) || !identity.test(draftId) || existing.some(photo=>photo.draftId!==draftId || photo.id===id)) invalid();
  const type = file.type as PhotoType;
  const buffer = await file.arrayBuffer();
  if (buffer.byteLength !== file.size) invalid();
  const header = inspectPhotoBytes(buffer,type);
  const bitmap = await createImageBitmap(new Blob([buffer],{type}));
  try {
    const {width,height} = dimensions(bitmap.width,bitmap.height);
    if (!(width===header.width && height===header.height) && !(width===header.height && height===header.width)) invalid();
    const scale = Math.min(1,previewDimension/Math.max(width,height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(width*scale));
    canvas.height = Math.max(1,Math.round(height*scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("photo_preview_unavailable");
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const preview = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("photo_preview_unavailable")),"image/png"));
    if (preview.size > maxPhotoBytes) throw Error("photo_limit");
    return {id,draftId,name:file.name,type,bytes:file.size,width,height,preview,gallery:false};
  } finally { bitmap.close(); }
}
/** Explicit projection; no original bytes, blob URLs or preview URLs in the snapshot. */
export function reviewPhotoMaterials(draftId: string, photos: readonly LocalPhoto[], photoSourceId: string | null) {
  if (!identity.test(draftId) || photos.length > maxPhotoCount || new Set(photos.map(p=>p.id)).size !== photos.length || photos.some(p=>p.draftId!==draftId || !identity.test(p.id)) || (photoSourceId !== null && !photos.some(p=>p.id===photoSourceId))) invalid();
  let previous: LocalPhoto[] = [];
  for (const photo of photos) {
    validatePhotoFile({name:photo.name,type:photo.type,size:photo.bytes},previous);
    dimensions(photo.width,photo.height);
    if (typeof photo.gallery !== "boolean" || photo.preview.type !== "image/png" || photo.preview.size < 1 || photo.preview.size > maxPhotoBytes) invalid();
    previous = [...previous,photo];
  }
  const media: PhotoReview[] = photos.map(({id,draftId,name,type,bytes,width,height,gallery})=>({id,draftId,name,type,bytes,width,height,gallery}));
  return {photoSourceId,media};
}

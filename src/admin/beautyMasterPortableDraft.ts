import { buildReviewedDraft, requireReviewedRows, type ReviewInput } from './beautyMasterReviewedDraft';
import { maxPhotoBytes, maxPhotoCount, maxPhotoTotalBytes, readLocalPhoto, reviewPhotoMaterials, type LocalPhoto } from './beautyMasterPhotoDraft';

// Explicit offline transport for the existing review UI, never a server or booking payload.
export const privateDraftFileMaxBytes = 36 * 1024 * 1024;
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/u;
const invalid = (): never => { throw Error('invalid_private_draft_file'); };
type PortablePhoto = {id: string; name: string; gallery: boolean; pngBase64: string};
export type PortableReviewFile = {version: 1; kind: 'go-irl-private-master-review'; review: ReviewInput; photos: PortablePhoto[]; photoSourceId: string | null};
const isRecord = (input: unknown): input is Record<string, unknown> => !!input && typeof input === 'object' && !Array.isArray(input);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value,k));
const safeBase64 = (s: string) => s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/u.test(s);
const encodedLength = (s: string) => s.length / 4 * 3 - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0);
const pngName = (value: string) => value.replace(/\.[^.]+$/u,'').slice(0,190) + '.png';
const toBase64 = (bytes: Uint8Array) => {let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary);};
const fromBase64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export function parsePortableReviewFile(text: string): PortableReviewFile {
  if (new TextEncoder().encode(text).length > privateDraftFileMaxBytes) return invalid();
  let data: unknown;try{data=JSON.parse(text);}catch{return invalid();}
  if (!isRecord(data) || !exact(data,['version','kind','review','photos','photoSourceId']) || data.version !== 1 || data.kind !== 'go-irl-private-master-review' || !isRecord(data.review) || !Array.isArray(data.photos)) return invalid();
  const r=data.review;
  if(!exact(r,['draftId','sourceId','sourceName','format','source','profile','decisions']) || !['draftId','sourceId','sourceName','format','source'].every(k=>typeof r[k]==='string') || !isRecord(r.profile) || !exact(r.profile,['publicName','profession','description','publicLocation','exactAddress','hours','contact']) || !Object.values(r.profile).every(v=>typeof v==='string') || !Array.isArray(r.decisions) || r.decisions.length>500) return invalid();
  if(r.decisions.some(d=>!isRecord(d)||!Object.keys(d).every(k=>['line','decision','fields'].includes(k))||!Number.isSafeInteger(d.line)||!['include','exclude'].includes(String(d.decision))||(d.fields!==undefined&&(!Array.isArray(d.fields)||d.fields.length!==3||!d.fields.every(x=>typeof x==='string')))))return invalid();
  // The existing native review model validates source, explicit row choices, limits and profile identity.
  const review=r as unknown as ReviewInput;
  requireReviewedRows(buildReviewedDraft(review));
  if(data.photos.length>maxPhotoCount) return invalid();
  let total=0;const ids=new Set<string>();const photos:PortablePhoto[]=[];
  for(const item of data.photos){
    if(!isRecord(item)||!exact(item,['id','name','gallery','pngBase64'])||typeof item.id!=='string'||!idPattern.test(item.id)||ids.has(item.id)||typeof item.name!=='string'||item.name.length>200||!item.name.toLowerCase().endsWith('.png')||typeof item.gallery!=='boolean'||typeof item.pngBase64!=='string'||item.pngBase64.length>Math.ceil(maxPhotoBytes/3)*4||!safeBase64(item.pngBase64))return invalid();
    // No external URLs and no path names. Decode only after size/count checks.
    // eslint-disable-next-line no-control-regex
    if(/[\u0000-\u001f\u007f/\\]/u.test(item.name))return invalid();
    const size=encodedLength(item.pngBase64);total+=size;if(size<1||size>maxPhotoBytes||total>maxPhotoTotalBytes)return invalid();
    ids.add(item.id);photos.push({id:item.id,name:item.name,gallery:item.gallery,pngBase64:item.pngBase64});
  }
  const sourceId=data.photoSourceId;if(sourceId!==null&&(typeof sourceId!=='string'||!ids.has(sourceId)))return invalid();
  return {version:1,kind:'go-irl-private-master-review',review,photos,photoSourceId:sourceId};
}

export async function exportPortableReviewFile(review:ReviewInput, photos:readonly LocalPhoto[], photoSourceId:string|null):Promise<string>{
  requireReviewedRows(buildReviewedDraft(review));reviewPhotoMaterials(review.draftId,photos,photoSourceId);
  const encoded:PortablePhoto[]=[];let total=0;
  for(const photo of photos) {const bytes=new Uint8Array(await photo.preview.arrayBuffer());total+=bytes.byteLength;if(total>maxPhotoTotalBytes) return invalid();encoded.push({id:photo.id,name:pngName(photo.name),gallery:photo.gallery,pngBase64:toBase64(bytes)});}
  const result=JSON.stringify({version:1,kind:'go-irl-private-master-review',review,photos:encoded,photoSourceId});
  parsePortableReviewFile(result);return result;
}
export async function restorePortableReviewFile(file:Pick<File,'size'|'text'>, readPhoto=readLocalPhoto){
  if(file.size<1||file.size>privateDraftFileMaxBytes)return invalid();
  const data=parsePortableReviewFile(await file.text());const photos:LocalPhoto[]=[];
  for(const item of data.photos){
    const bytes=fromBase64(item.pngBase64);const input=new File([bytes.buffer],item.name,{type:'image/png'});
    const photo=await readPhoto(input,data.review.draftId,photos,item.id);photos.push({...photo,name:item.name,gallery:item.gallery});
  }
  reviewPhotoMaterials(data.review.draftId,photos,data.photoSourceId);
  return {...data,photos,snapshot:{...requireReviewedRows(buildReviewedDraft(data.review)),...reviewPhotoMaterials(data.review.draftId,photos,data.photoSourceId)}};
}

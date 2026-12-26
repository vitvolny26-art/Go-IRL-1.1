import { describe, expect, it, vi } from 'vitest';
import { exportPortableReviewFile, parsePortableReviewFile, restorePortableReviewFile, privateDraftFileMaxBytes } from './beautyMasterPortableDraft';
import type { LocalPhoto } from './beautyMasterPhotoDraft';
import type { ReviewInput } from './beautyMasterReviewedDraft';

const review:ReviewInput={draftId:'private-test',sourceId:'price-v1',sourceName:'fixture.txt',format:'text',source:'Haircut | 650 Kč\nColour | od 1200 Kč\nHighlights | od 1700 Kč',profile:{publicName:'TEST',profession:'hairdresser',description:'',publicLocation:'TEST CITY',exactAddress:'PRIVATE TEST',hours:'',contact:'PRIVATE TEST'},decisions:[1,2,3].map(line=>({line,decision:'include' as const}))};
const file=(text:string)=>new File([text],'draft.json',{type:'application/json'});
const portable=()=>({version:1,kind:'go-irl-private-master-review',review:structuredClone(review),photos:[],photoSourceId:null});
const preview=new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:'image/png'});
const photo:LocalPhoto={id:'test-photo',draftId:review.draftId,name:'fixture.png',type:'image/png',bytes:preview.size,width:1,height:1,preview,gallery:true};

describe('private portable master review file',()=>{
 it('round trips native reviewed source with explicit price kinds and null schedule/durations',async()=>{
   const text=await exportPortableReviewFile(review,[],null);
   const restored=await restorePortableReviewFile(file(text));
   expect(restored.snapshot.services.map(s=>s.price?.kind)).toEqual(['fixed','from','from']);
   expect(restored.snapshot.services.map(s=>s.durationMinutes)).toEqual([null,null,null]);
   expect(restored.snapshot.profile.hours).toBeNull();
   expect(restored.snapshot.services.every(s=>s.disposition==='display-only')).toBe(true);
 });
 it('requires explicit review and rejects malformed or unsupported data',()=>{
   const p=portable();p.review.decisions=[];expect(()=>parsePortableReviewFile(JSON.stringify(p))).toThrow();
   expect(()=>parsePortableReviewFile(JSON.stringify({...portable(),kind:'public-profile'}))).toThrow();
   expect(()=>parsePortableReviewFile(JSON.stringify({...portable(),review:{...review,profile:{...review.profile,role:'admin'}}}))).toThrow();
   expect(()=>parsePortableReviewFile(JSON.stringify({...portable(),photos:[{id:'test',name:'../x.png',gallery:true,pngBase64:'AAAA'}]}))).toThrow();
   expect(()=>parsePortableReviewFile(JSON.stringify({...portable(),photoSourceId:'missing'}))).toThrow();
   expect(()=>parsePortableReviewFile(JSON.stringify({...portable(),photos:[{id:'test',name:'x.png',gallery:true,pngBase64:'https://external.invalid'}]}))).toThrow();
 });
 it('validates file size before reading bytes',async()=>{
   const read=vi.fn();await expect(restorePortableReviewFile({size:privateDraftFileMaxBytes+1,text:read})).rejects.toThrow();expect(read).not.toHaveBeenCalled();
 });
 it('preserves selected local photo bytes and gallery marker through validated decoder, no remote URLs',async()=>{
   const text=await exportPortableReviewFile(review,[photo],photo.id);
   const reader=vi.fn(async (f:File,draftId:string,_existing:readonly LocalPhoto[],id?:string)=>({...photo,id:id!,draftId,name:f.name,bytes:f.size,preview:new Blob([await f.arrayBuffer()],{type:'image/png'})}));
   const restored=await restorePortableReviewFile(file(text),reader);
   expect(reader).toHaveBeenCalledOnce();expect(restored.photos[0].gallery).toBe(true);expect(restored.photoSourceId).toBe(photo.id);
   expect(new Uint8Array(await restored.photos[0].preview.arrayBuffer())).toEqual(new Uint8Array(await preview.arrayBuffer()));
   expect(text).not.toContain('https://');
 });
 it('rejects invalid decoder results before publishing any UI snapshot',async()=>{
   const text=await exportPortableReviewFile(review,[photo],null);
   const reader=vi.fn(async()=>{throw Error('invalid_photo');});
   await expect(restorePortableReviewFile(file(text),reader)).rejects.toThrow('invalid_photo');
 });
});

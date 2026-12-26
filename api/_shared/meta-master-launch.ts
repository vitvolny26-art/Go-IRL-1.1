import { createHash } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
const maxBytes=8*1024*1024;
const sha=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const coverPairs={
 nails:[
  ["/services/share-6x5/s-01-manicure.webp","6520cf22af7ff80eb4d4f6d62315e0b43bde23c14c038dbfac3e9ab9e4d90ea3"],
  ["/services/sheets-9x16/s-01-manicure.webp","34ab8eb0d029744f5633b17c5ef9870fd70aed0276cdaef9c28c09d5c84c53d7"]],
 barber:[
  ["/services/share-6x5/s-02-barber.webp","792210098fa4719a910d29291fd7928eec5f47bdc82e858726e0630086518efb"],
  ["/services/sheets-9x16/s-02-barber.webp","e424564e5f1975ef8bd1c552defa93c3e3a4cfbf15c18f3c8ca0e70b29abf481"]],
} as const;
type Launch={id:string;mediaKind:"photo"|"cover";sourceKey:string;fingerprint:string;expiresAt:string;evidenceId:string};
export function parseMasterLaunch(value:unknown,now=Date.now()):Launch|null {
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const x=value as Record<string,unknown>;
 if(typeof x.id!=="string"||!uuid.test(x.id)||typeof x.fingerprint!=="string"||!digest.test(x.fingerprint)||
  typeof x.evidenceId!=="string"||!uuid.test(x.evidenceId)||typeof x.expiresAt!=="string"||!(Date.parse(x.expiresAt)>=now+86700000&&Date.parse(x.expiresAt)<=now+14*86400000)||
  typeof x.sourceKey!=="string")return null;
 if(x.mediaKind==="photo"){
  if(!/^[A-Za-z0-9:_-]+\/beauty-portfolio\/[a-f0-9-]{36}\.jpg$/i.test(x.sourceKey)||
   typeof x.photoObjectId!=="string"||!uuid.test(x.photoObjectId)||!Number.isFinite(Date.parse(String(x.photoObjectUpdatedAt))))return null;
 }else if(x.mediaKind==="cover"){
  if(x.sourceKey!=="nails"&&x.sourceKey!=="barber")return null;
 }else return null;
 return {id:x.id,mediaKind:x.mediaKind,sourceKey:x.sourceKey,fingerprint:x.fingerprint,expiresAt:x.expiresAt,evidenceId:x.evidenceId};
}

async function checkedBlob(blob:Blob|null){
 if(!blob||blob.size<4||blob.size>maxBytes)throw Error("master_launch_source_size");
 return Buffer.from(await blob.arrayBuffer());
}
async function getCover(path:string,hash:string,fetcher:typeof fetch){
 const response=await fetcher("https://go-irl.fun"+path,{redirect:"error",signal:AbortSignal.timeout(5000)});
 if(!response.ok||response.headers.get("content-type")?.split(";")[0]!=="image/webp"||Number(response.headers.get("content-length")||0)>maxBytes||!response.body)throw Error("master_launch_cover_unavailable");
 const reader=response.body.getReader();const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const part=await reader.read();if(part.done)break;total+=part.value.length;if(total>maxBytes)throw Error("master_launch_source_size");chunks.push(part.value);}}
 finally{await reader.cancel().catch(()=>undefined)}
 const b=Buffer.concat(chunks);if(sha(b)!==hash)throw Error("master_launch_cover_changed");
 return b;
}
export async function makeMasterSourceCrop(bytes:Uint8Array,format:"jpeg"|"webp",width:number,height:number){
 if(bytes.length<4||bytes.length>maxBytes)throw Error("master_launch_source_size");
 const image=sharp(bytes,{limitInputPixels:24_000_000,failOn:"error"});
 const meta=await image.metadata();
 if(meta.format!==format||!meta.width||!meta.height||meta.width<600||meta.height<600||(meta.pages??1)>1)throw Error("master_launch_source_invalid");
 // Existing transparent-text renderer composites onto these original naturally cropped
 // pixels. No enhancement, dimming, logo, text, generated person or fake button.
 const result=await image.autoOrient().resize(width,height,{fit:"cover",position:"centre"}).jpeg({quality:92}).toBuffer();
 if(result.length>maxBytes)throw Error("master_launch_source_size");
 return result;
}
export type LaunchDeps={
 list:()=>Promise<unknown[]>;
 downloadPhoto:(path:string)=>Promise<Buffer>;
 downloadCover:(path:string,hash:string)=>Promise<Buffer>;
 putExact:(path:string,bytes:Buffer)=>Promise<void>;
 complete:(id:string,fingerprint:string)=>Promise<boolean>;
};
export async function prepareMasterLaunch(deps:LaunchDeps,now=Date.now()){
 const rows=await deps.list();if(rows.length===0)return {status:"empty"} as const;
 if(rows.length!==1)throw Error("master_launch_ambiguous_source");
 const x=parseMasterLaunch((rows[0] as {candidate?:unknown})?.candidate,now);if(!x)throw Error("master_launch_invalid_source");
 let feed:Buffer,story:Buffer;
 if(x.mediaKind==="photo"){
  const raw=await deps.downloadPhoto(x.sourceKey);
  [feed,story]=await Promise.all([makeMasterSourceCrop(raw,"jpeg",1200,900),makeMasterSourceCrop(raw,"jpeg",1080,1920)]);
 }else{
  const pair=coverPairs[x.sourceKey as keyof typeof coverPairs];if(!pair)throw Error("master_launch_cover_unavailable");
  const [f,s]=await Promise.all(pair.map(([path,hash])=>deps.downloadCover(path,hash)));
  // Recheck bytes at the shared dependency seam before creating both exact assets.
  if(sha(f)!==pair[0][1]||sha(s)!==pair[1][1])throw Error("master_launch_cover_changed");
  [feed,story]=await Promise.all([makeMasterSourceCrop(f,"webp",1200,900),makeMasterSourceCrop(s,"webp",1080,1920)]);
 }
 await deps.putExact("masters/olomouc/"+x.id+"-4x3.jpg",feed);
 await deps.putExact("masters/olomouc/"+x.id+"-9x16.jpg",story);
 const done=await deps.complete(x.id,x.fingerprint);
 return {status:done?"ready_for_telegram_review":"source_changed_or_already_ready"} as const;
}
export async function productionMasterLaunch(db:SupabaseClient,fetcher:typeof fetch=fetch){
 const enrollment=await db.rpc("int009_social_016_enroll_published_master_launch");
 if(enrollment.error?.code==="42883"||enrollment.error?.code==="PGRST202")return {status:"migration_pending"};
 if(enrollment.error)throw Error("master_launch_enrollment_failed");
 return prepareMasterLaunch({
  list:async()=>{const r=await db.rpc("int009_social_016_master_launch_candidate",{p_campaign_id:null});if(r.error?.code==="42883"||r.error?.code==="PGRST202")return [];if(r.error||!Array.isArray(r.data))throw Error("master_launch_source_unavailable");return r.data;},
  downloadPhoto:async path=>{const r=await db.storage.from("beauty-share-cards").download(path);if(r.error)throw Error("master_launch_photo_unavailable");return checkedBlob(r.data);},
  downloadCover:(path,hash)=>getCover(path,hash,fetcher),
  putExact:async(path,bytes)=>{
   const from=db.storage.from("city-posters-media");
   // Never overwrite. Recover only by comparing the complete stored bytes.
   const uploaded=await from.upload(path,bytes,{contentType:"image/jpeg",cacheControl:"3600",upsert:false});
   const stored=await from.download(path);
   if(stored.error||sha(await checkedBlob(stored.data))!==sha(bytes))throw Error(uploaded.error?"master_launch_source_collision":"master_launch_source_readback_failed");
  },
  complete:async(id,fingerprint)=>{const r=await db.rpc("int009_social_016_complete_master_launch",{p_campaign_id:id,p_fingerprint:fingerprint});if(r.error)throw Error("master_launch_complete_failed");return r.data===true;}
 });
}

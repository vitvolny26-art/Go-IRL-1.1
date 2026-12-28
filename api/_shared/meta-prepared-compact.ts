import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {assertPreparedJpeg,parsePreparedMasterRequest,parsePreparedMasterStage,productionPreparedMasterPreflight,type PreparedMasterRequest} from "./meta-prepared-master.js";
import {approvedActivityCard,assertFastRelayScope,assertPreparedFeedScope,runProductionMetaSocialRelay,type ApprovedRelayRow,type ApprovedManifest,type FastRelayTarget} from "./meta-social-relay.js";
const digest=/^[a-f0-9]{64}$/;
const rev=/^social-003-prepared-[a-f0-9]{32}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hash=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const record=(x:unknown)=>x!==null&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:null;
const sameTime=(x:unknown,y:unknown)=>Number.isFinite(Date.parse(String(x)))&&Date.parse(String(x))===Date.parse(String(y));
const canonical=(x:unknown):unknown=>Array.isArray(x)?x.map(canonical):record(x)?Object.fromEntries(Object.entries(x as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):x;
const equal=(a:unknown,b:unknown)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export type CompactAdvance={request:PreparedMasterRequest;revision:string;expiresAt:string;manifest:ApprovedManifest};
export function parseCompactAdvance(value:unknown):CompactAdvance|null {
 const o=record(value),m=record(o?.manifest),r=parsePreparedMasterRequest(o?.request);
 if(!o||!m||!r||Object.keys(o).sort().join(",")!=="expiresAt,manifest,request,revision"||
 typeof o.revision!=="string"||!rev.test(o.revision)||typeof o.expiresAt!=="string"||
 Object.keys(m).sort().join(",")!=="approvedAt,caption,catalogFingerprint,feedSha256,locale,masterProfession,occurrenceId,preparedFeed,reviewKey,sourceFingerprint,sourceKind,sourceSlug,sourceUpdatedAt,storySha256"||
 m.preparedFeed!==true||m.sourceKind!=="master"||m.locale!=="cs"||m.storySha256!==""||
 m.feedSha256!==r.feedSha256||m.caption!==r.caption||m.sourceFingerprint!==r.sourceFingerprint||
 typeof m.catalogFingerprint!=="string"||!digest.test(m.catalogFingerprint)||typeof m.occurrenceId!=="string"||!uuid.test(m.occurrenceId)||
 m.reviewKey!=="s0review-"+BigInt("0x"+o.revision.slice(-32,-16)).toString()) return null;
 try{approvedActivityCard({eventId:r.campaignId,revision:o.revision,expiresAt:o.expiresAt},m as ApprovedManifest)}catch{return null;}
 return {request:r,revision:o.revision,expiresAt:o.expiresAt,manifest:m as ApprovedManifest};
}
type Card=Record<string,unknown>;
export type CompactDeps={
 read:(eventId:string)=>Promise<ApprovedRelayRow[]>;
 preflight:(r:PreparedMasterRequest)=>Promise<Card>;
 privateRead:(path:string)=>Promise<Uint8Array>;
 publicPutExact:(path:string,bytes:Uint8Array)=>Promise<void>;
 publicRead:(path:string)=>Promise<Uint8Array>;
 enqueue:(x:CompactAdvance)=>Promise<void>;
 step:(target:FastRelayTarget)=>Promise<unknown>;
};
function exactRows(rows:ApprovedRelayRow[],x:CompactAdvance){
 const target={eventId:x.request.campaignId,revision:x.revision,reviewKey:x.manifest.reviewKey};
 const first=assertFastRelayScope(rows,target);
 assertPreparedFeedScope(rows,first.approval_manifest);
 if(!equal(first.approval_manifest,x.manifest)||!sameTime(first.event_expires_at,x.expiresAt))throw Error("compact_queue_conflict");
 return target;
}
function result(rows:ApprovedRelayRow[],x:CompactAdvance){
 exactRows(rows,x);
 const receipt=rows.map(({placement,status,provider_id})=>({placement,status,provider_id}));
 const posts=receipt.filter(r=>r.placement.endsWith("_feed"));
 const published=posts.filter(r=>r.status==="published"&&/^\d{5,30}(?:_\d{5,30})?$/.test(r.provider_id??"")).length;
 const state=published===2?"published_verified_feeds_stories_skipped":posts.some(r=>r.status==="needs_review")?"publication_needs_attention":receipt.every(r=>r.status==="cancelled"&&!r.provider_id)?"expired_unpublished":"pending";
 return {mode:"compact-feed-v1",eventId:x.request.campaignId,revision:x.revision,reviewKey:x.manifest.reviewKey,state,published,receipt};
}
export async function advanceCompactFeed(input:unknown,d:CompactDeps,now=Date.now()){
 const x=parseCompactAdvance(input);if(!x)throw Error("compact_invalid_approval");
 let rows=await d.read(x.request.campaignId);
 if(!rows.length){
  if(Date.parse(x.expiresAt)<=now+60_000||Date.parse(x.manifest.approvedAt)>now+60_000||Date.parse(x.manifest.approvedAt)<=now-86400000)throw Error("compact_expired_approval");
  const p=await d.preflight(x.request),m=x.manifest;
  if(p.preparedFeed!==true||p.publicationAllowed!==false||p.id!==x.request.campaignId||p.profileId!==x.request.profileId||
    p.revision!==x.revision||p.catalogFingerprint!==m.catalogFingerprint||p.masterProfession!==m.masterProfession||
    p.sourceSlug!==m.sourceSlug||p.occurrenceId!==m.occurrenceId||p.sourceFingerprint!==m.sourceFingerprint||
    p.caption!==m.caption||p.feedSha256!==m.feedSha256||!sameTime(p.sourceUpdatedAt,m.sourceUpdatedAt)||!sameTime(p.expiresAt,x.expiresAt))throw Error("compact_preflight_changed");
  const privatePath="social-prepared/"+x.request.campaignId+"/"+m.feedSha256+".jpg";
  const publicPath="meta-social/olomouc/"+x.request.campaignId+"/"+x.revision+"/feed.jpg";
  const bytes=await d.privateRead(privatePath);
  await assertPreparedJpeg(bytes,"feed",m.feedSha256);
  await d.publicPutExact(publicPath,bytes);
  const check=await d.publicRead(publicPath);
  if(hash(check)!==m.feedSha256)throw Error("compact_public_readback_mismatch");
  await d.enqueue(x); // existing SQL rechecks owner, rights, fingerprint and exact revision.
  rows=await d.read(x.request.campaignId);
 }
 const target=exactRows(rows,x),before=result(rows,x);
 if(before.state!=="pending")return before;
 // Exact existing bounded relay owns provider claims, consent checks, idempotency and expiration.
 await d.step(target);
 return result(await d.read(x.request.campaignId),x);
}
// Atomic global SQL reservation protects against concurrent revisions. An interrupted
// Telegram send is deliberately fail-closed; use exact execution receipts for
// operator reconciliation, never automatically resend an ambiguous message.
export async function claimCompactPreview(input:unknown,deps:{
 preflight:(r:PreparedMasterRequest,jpeg?:Uint8Array)=>Promise<Card>;
 readExact:(path:string)=>Promise<Uint8Array>;
 claim:(path:string,value:Uint8Array,card:Card,parentReviewKey:string|null)=>Promise<boolean>;
}){
 const wrapper=record(input);
 const parent=wrapper?.parentReviewKey??null;
 if(parent!==null&&(typeof parent!=="string"||!/^s0review-[0-9]{1,20}$/.test(parent)))throw Error("compact_preview_invalid_parent");
 const body=wrapper&&"request" in wrapper?Object.fromEntries(Object.entries(wrapper).filter(([k])=>k!=="parentReviewKey")):input;
 const stage=parsePreparedMasterStage(body);
 if(record(body)&&"jpegBase64" in (body as Record<string,unknown>)&&!stage)throw Error("compact_preview_invalid_jpeg");
 const request=stage?.request??parsePreparedMasterRequest(record(body)?.request??body);
 if(!request)throw Error("compact_preview_invalid");
 const card=await deps.preflight(request,stage?.jpeg);
 if(card.preparedFeed!==true||card.publicationAllowed!==false||card.id!==request.campaignId||typeof card.revision!=="string"||!rev.test(card.revision)||card.feedSha256!==request.feedSha256)throw Error("compact_preview_source_mismatch");
 const reviewKey="s0review-"+BigInt("0x"+card.revision.slice(-32,-16)).toString();
 const path="social-approval/"+reviewKey+"/feed.jpg";
 const bytes=await deps.readExact("social-prepared/"+request.campaignId+"/"+request.feedSha256+".jpg");
 await assertPreparedJpeg(bytes,"feed",request.feedSha256);
 if(!await deps.claim(path,bytes,card,parent as string|null))throw Error("compact_preview_already_reserved");
 return {...card,previewClaimed:true};
}
export async function productionCompactPreview(db:SupabaseClient,input:unknown){
 return claimCompactPreview(input,{
  preflight:(r,b)=>productionPreparedMasterPreflight(db,r,b),
  readExact:async p=>{const r=await db.storage.from("activity-share-cards").download(p);if(r.error||!r.data||r.data.size>8_000_000)throw Error("compact_preview_unavailable");return new Uint8Array(await r.data.arrayBuffer());},
  claim:async(_p,_b,c,parent)=>{const r=await db.rpc("int009_social018_claim_shared",{p_event:c.id,p_revision:c.revision,p_key:"s0review-"+BigInt("0x"+String(c.revision).slice(-32,-16)).toString(),p_parent:parent});return !r.error&&r.data===true;},
 });
}
export async function compactControl(db:SupabaseClient){
 const r=await db.from("int009_social018_control").select("enabled,event_id,revision,review_key,claimed_at").eq("singleton",true).single();
 if(r.error||!r.data)throw Error("compact_control_unavailable");return r.data;
}
export async function productionCompactRelease(db:SupabaseClient,input:unknown){
 const x=record(input);
 if(!x||Object.keys(x).sort().join(",")!=="cleanupDone,eventId,reviewKey,revision"||typeof x.cleanupDone!=="boolean"||typeof x.eventId!=="string"||!uuid.test(x.eventId)||typeof x.revision!=="string"||!rev.test(x.revision)||x.reviewKey!=="s0review-"+BigInt("0x"+x.revision.slice(-32,-16)).toString())throw Error("compact_release_scope");
 if(x.cleanupDone!==true)return {released:false,eventId:x.eventId,revision:x.revision,reviewKey:x.reviewKey};
 const r=await db.rpc("int009_social018_release",{p_event:x.eventId,p_revision:x.revision,p_key:x.reviewKey});
 if(r.error||r.data!==true)throw Error("compact_release_blocked");return {released:true,eventId:x.eventId,revision:x.revision,reviewKey:x.reviewKey};
}
export async function productionCompactAdvance(db:SupabaseClient,input:unknown){
 const x=parseCompactAdvance(input);if(!x)throw Error("compact_invalid_approval");
 const c=await compactControl(db);
 if(!c.enabled||c.event_id!==x.request.campaignId||c.revision!==x.revision||c.review_key!==x.manifest.reviewKey)throw Error("compact_slot_mismatch");
 const download=async(bucket:string,path:string)=>{
  const r=await db.storage.from(bucket).download(path);
  if(r.error||!r.data||r.data.size>8_000_000)throw Error("compact_asset_unavailable");
  return new Uint8Array(await r.data.arrayBuffer());
 };
 return advanceCompactFeed(input,{
  read:async id=>{const r=await db.from("int009_meta_social_relay").select("event_id,revision,placement,status,event_expires_at,expires_at,upload_id,provider_id,created_at,updated_at,approval_manifest").eq("event_id",id);if(r.error)throw Error("compact_queue_unavailable");return r.data as ApprovedRelayRow[];},
  preflight:r=>productionPreparedMasterPreflight(db,r),
  privateRead:p=>download("activity-share-cards",p),
  publicPutExact:async(p,b)=>{const r=await db.storage.from("city-posters-media").upload(p,b,{contentType:"image/jpeg",cacheControl:"0",upsert:false});if(r.error&&hash(await download("city-posters-media",p))!==hash(b))throw Error("compact_asset_collision");},
  publicRead:p=>download("city-posters-media",p),
  enqueue:async x=>{const r=await db.rpc("int009_enqueue_social_017_prepared_master",{p_event_id:x.request.campaignId,p_revision:x.revision,p_expires_at:x.expiresAt,p_manifest:x.manifest});if(r.error)throw Error("compact_enqueue_blocked");},
  step:runProductionMetaSocialRelay,
 });
}

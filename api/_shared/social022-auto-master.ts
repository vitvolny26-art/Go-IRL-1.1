import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
import {assertPreparedCaption,assertPreparedJpeg,parsePreparedMasterRequest,productionPreparedMasterPreflight,type PreparedMasterRequest} from "./meta-prepared-master.js";
import {parseCompactAdvance,productionCompactAdvance,productionCompactRelease} from "./meta-prepared-compact.js";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
const actor="telegram:509799028";
const object=(x:unknown)=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:null;
const sha=(x:Uint8Array|string)=>createHash("sha256").update(x).digest("hex");
const key=(r:string)=>"s0review-"+BigInt("0x"+r.slice(-32,-16)).toString();
const revisionOf=(r:PreparedMasterRequest,catalog:string)=>"social-003-prepared-"+sha(JSON.stringify([r.campaignId,r.sourceFingerprint,catalog,r.caption,r.feedSha256])).slice(0,32);
const clean=(x:unknown,max:number)=>typeof x==="string"&&x.trim().length>0&&x.length<=max&&!Array.from(x).some(c=>{const n=c.codePointAt(0)??0;return n<32||n===127})?x.trim():null;
type Candidate={jobId:string;profileId:string;owner:string;slug:string;name:string;location:string;profession:string;sourceKey:string;artworkPath:string;services:{name:string;price:number;priceKind:"fixed"|"from"}[]};
export function parseAutoCandidate(x:unknown):Candidate|null{
 const o=object(x);if(!o||o.mode!=="prepare"||typeof o.jobId!=="string"||!uuid.test(o.jobId)||typeof o.profileId!=="string"||!uuid.test(o.profileId)||typeof o.owner!=="string"||!/^[-a-zA-Z0-9:_]+$/.test(o.owner)||typeof o.slug!=="string"||!/^[-a-z0-9]{2,120}$/.test(o.slug)||typeof o.profession!=="string"||!["nails","barber","massage","hairdresser"].includes(o.profession)||typeof o.sourceKey!=="string"||!digest.test(o.sourceKey)||!clean(o.name,60)||!clean(o.location,70)||!Array.isArray(o.services)||o.services.length<1||o.services.length>12)return null;
 if(typeof o.artworkPath!=="string"||!o.artworkPath.startsWith(o.owner+"/beauty-share-card/generated/")||!/^[-a-zA-Z0-9:_]+\/beauty-share-card\/generated\/[a-z0-9_-]{1,80}\/telegram\/cs\.jpg$/.test(o.artworkPath))return null;
 const services=o.services.map(s=>object(s));if(services.some(s=>!s||!clean(s.name,60)||!Number.isSafeInteger(s.price)||Number(s.price)<=0||!["fixed","from"].includes(String(s.priceKind))))return null;
 return o as Candidate;
}
export function autoCaption(c:Candidate){
 const url="https://go-irl.fun/master/"+c.profession+"/"+c.slug+"/cs";
 const category:Record<string,string>={massage:"Masáže",hairdresser:"Kadeřnictví",barber:"Barber",nails:"Manikúra"};
 const caption=[c.name+" | "+category[c.profession],"📍 "+c.location,...c.services.map(x=>"• "+x.name+" – "+(x.priceKind==="from"?"od ":"")+x.price+" Kč"),"","Více informací a rezervace termínu:",url,"","#Olomouc #GOIRL"].join("\n");
 if(caption.length>2200)throw Error("social022_caption_too_long");
 assertPreparedCaption(caption,url);return caption;
}
export async function adaptCurrentCard(bytes:Uint8Array){
 if(bytes.length<4||bytes.length>8_000_000)throw Error("social022_invalid_card");
 const {default:sharp}=await import("sharp");
 const image=sharp(bytes,{failOn:"error",limitInputPixels:3_000_000}),m=await image.metadata();
 if(m.format!=="jpeg"||m.pages&&m.pages!==1||(m.orientation??1)!==1||m.height!==900||![1080,1200].includes(m.width??0))throw Error("social022_card_dimensions");
 const output=m.width===1200?bytes:await image.extend({left:60,right:60,top:0,bottom:0,extendWith:"mirror"}).jpeg({quality:92}).toBuffer();
 await assertPreparedJpeg(output,"feed",sha(output));return output;
}
async function rpc(db:SupabaseClient,name:string,args:Record<string,unknown>={}){
 const r=await db.rpc(name,args);if(r.error)throw Error("social022_"+name+"_failed");return r.data;
}
async function readAsset(db:SupabaseClient,bucket:string,path:string){
 const r=await db.storage.from(bucket).download(path);if(r.error||!r.data||r.data.size>8_000_000)throw Error("social022_asset_unavailable");return new Uint8Array(await r.data.arrayBuffer());
}
async function putExact(db:SupabaseClient,path:string,b:Uint8Array){
 const r=await db.storage.from("activity-share-cards").upload(path,b,{contentType:"image/jpeg",cacheControl:"0",upsert:false});
 if(r.error&&sha(await readAsset(db,"activity-share-cards",path))!==sha(b))throw Error("social022_asset_collision");
}
async function provisional(db:SupabaseClient,id:string){
 const c=object(await rpc(db,"int009_social022_review_source",{p_id:id}));
 if(!c||c.id!==id||c.autoReview!==true||c.publicationAllowed!==false||typeof c.catalogFingerprint!=="string"||!digest.test(c.catalogFingerprint))throw Error("social022_review_source");
 const request=parsePreparedMasterRequest({campaignId:id,profileId:c.profileId,sourceFingerprint:c.sourceFingerprint,caption:c.caption,feedSha256:c.feedSha256});
 if(!request||sha(request.caption)!==c.ownerCaptionSha256)throw Error("social022_consent_hash");
 const revision=revisionOf(request,c.catalogFingerprint);const card:Record<string,unknown>&{revision:string;reviewKey:string}={...c,revision,reviewKey:key(revision)};return {request,card};
}
type AutoJobDeps={claim:()=>Promise<unknown>;download:(p:string)=>Promise<Uint8Array>;stage:(p:string,b:Uint8Array)=>Promise<void>;finish:(c:Candidate,hash:string,caption:string)=>Promise<boolean>;loadReview:(id:string)=>Promise<{request:PreparedMasterRequest}>;dispatch:(r:PreparedMasterRequest)=>Promise<void>;fail:(id:string,reason:string)=>Promise<void>};
export async function runAutoIntake(d:AutoJobDeps){
 const job=object(await d.claim());if(!job)return {state:"idle"};
 const id=typeof job.jobId==="string"&&uuid.test(job.jobId)?job.jobId:null;if(!id)throw Error("social022_job_scope");
 try{
  if(job.mode==="prepare"){
   const c=parseAutoCandidate(job);if(!c)throw Error("social022_invalid_candidate");
   const caption=autoCaption(c),image=await adaptCurrentCard(await d.download(c.artworkPath)),hash=sha(image);
   await d.stage("social-consent/"+id+"/"+hash+".jpg",image);
   if(!await d.finish(c,hash,caption))throw Error("social022_prepare_conflict");
   return {state:"awaiting_owner",id};
  }
  if(job.mode==="review"){
   const x=await d.loadReview(id);await d.dispatch(x.request);
   return {state:"review_dispatched",id};
  }
  throw Error("social022_bad_job_mode");
 }catch(error){const code=error instanceof Error&&/^social022_[a-z0-9_]+$/.test(error.message)?error.message:"social022_intake_failed";await d.fail(id,code);return {state:"needs_review",id,code};}
}
export async function productionAutoIntake(db:SupabaseClient,secret:string,fetcher:typeof fetch=fetch){
 return runAutoIntake({
  claim:()=>rpc(db,"int009_social022_claim_job"),
  download:p=>readAsset(db,"beauty-share-cards",p),
  stage:(p,b)=>putExact(db,p,b),
  finish:async(c,h,caption)=>await rpc(db,"int009_social022_finish_prepare",{p_id:c.jobId,p_source_key:c.sourceKey,p_hash:h,p_caption:caption})===true,
  loadReview:id=>provisional(db,id),
  dispatch:async request=>{
   const r=await fetcher("https://n8n.go-irl.fun/webhook/go-irl-social022-auto-intake",{method:"POST",redirect:"error",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({mode:"prepared-master-feed-v1",request,autoReview:true}),signal:AbortSignal.timeout(30000)});
   if(!r.ok)throw Error("social022_dispatch_not_verified");
   const job=await jobRow(db,request.campaignId);if(!job.preview_receipt)throw Error("social022_preview_receipt_missing");
  },
  fail:async(id,reason)=>{await rpc(db,"int009_social022_fail_job",{p_id:id,p_error:reason});}
 });
}
// Prepare only a private owner-approved draft: exact asset, no media verification or campaign enrollment yet.
export async function productionAutoReview(db:SupabaseClient,input:unknown){
 const o=object(input);if(!o||o.autoReview!==true||o.parentReviewKey!==null||Object.keys(o).sort().join(",")!=="autoReview,parentReviewKey,request")throw Error("social022_invalid_review");
 const req=parsePreparedMasterRequest(o.request);if(!req)throw Error("social022_invalid_review");
 const p=await provisional(db,req.campaignId);
 if(JSON.stringify(req)!==JSON.stringify(p.request))throw Error("social022_review_changed");
 const path="social-consent/"+req.campaignId+"/"+req.feedSha256+".jpg",b=await readAsset(db,"activity-share-cards",path);
 await assertPreparedJpeg(b,"feed",req.feedSha256);await putExact(db,"social-prepared/"+req.campaignId+"/"+req.feedSha256+".jpg",b);
 if(await rpc(db,"int009_social022_claim_review",{p_id:req.campaignId,p_revision:p.card.revision,p_key:p.card.reviewKey})!==true)throw Error("social022_busy_or_stale");
 return {...p.card,previewClaimed:true,feedOnly:true,templateVersion:"goirl-prepared-feed-v1"};
}
type ModeratorApproval={actor:string;action:string;callbackId:string;messageId:string};
export function parseAutoApproval(v:unknown){
 const o=object(v),a=object(o?.moderation);
 if(!o||!a||Object.keys(a).sort().join(",")!=="action,actor,callbackId,messageId"||a.actor!==actor||a.action!=="publish_and_confirm_rights"||typeof a.callbackId!=="string"||!/^[-a-zA-Z0-9_]{1,100}$/.test(a.callbackId)||typeof a.messageId!=="string"||!/^\d{1,15}$/.test(a.messageId))return null;
 const x=parseCompactAdvance(Object.fromEntries(Object.entries(o).filter(([k])=>k!=="moderation")));return x?{x,approval:a as ModeratorApproval}:null;
}
async function jobRow(db:SupabaseClient,id:string){
 const r=await db.from("int009_social022_jobs").select("id,profile_id,state,preview_revision,preview_key,approval,preview_receipt,actual_revision,actual_key,actual_manifest").eq("id",id).maybeSingle();
 if(r.error||!r.data)throw Error("social022_job_missing");return r.data;
}
// The trusted n8n worker calls only after real private Telegram callback CAS.
// Technical revision changes on actual enrollment; the owner-approved caption and JPEG do not.
export async function productionAutoAdvance(db:SupabaseClient,input:unknown){
 const parsed=parseAutoApproval(input);if(!parsed)throw Error("social022_invalid_approval");
 const {x,approval}=parsed,id=x.request.campaignId;
 const job=await jobRow(db,id);
 if(job.preview_revision!==x.revision||job.preview_key!==x.manifest.reviewKey||job.profile_id!==x.request.profileId)throw Error("social022_job_scope");
 const p=await provisional(db,id);
 if(p.card.revision!==x.revision||p.card.reviewKey!==x.manifest.reviewKey||p.request.caption!==x.request.caption||p.request.feedSha256!==x.request.feedSha256||p.request.sourceFingerprint!==x.request.sourceFingerprint||p.card.catalogFingerprint!==x.manifest.catalogFingerprint||p.card.occurrenceId!==x.manifest.occurrenceId||p.card.masterProfession!==x.manifest.masterProfession||p.card.sourceSlug!==x.manifest.sourceSlug)throw Error("social022_approval_stale");
 if(await rpc(db,"int009_social022_moderate",{p_id:id,p_revision:x.revision,p_key:x.manifest.reviewKey,p_hash:x.request.feedSha256,p_caption_hash:sha(x.request.caption),p_approval:approval})!==true)throw Error("social022_moderator_blocked");
 const cards=await rpc(db,"int009_social_017_prepared_feed_source",{p_event_id:id}),source=Array.isArray(cards)&&cards.length===1?object(cards[0]?.card):null;
 if(!source||source.ownerCaptionSha256!==sha(x.request.caption))throw Error("social022_verified_source");
 const actualRequest=parsePreparedMasterRequest({...x.request,sourceFingerprint:source.sourceFingerprint});if(!actualRequest)throw Error("social022_actual_request");
 // Existing verified source + private JPEG; do not re-run preflight after relay has already been queued.
 const prior=await jobRow(db,id);
 const actualCard:Record<string,unknown>=prior.actual_manifest?source:await productionPreparedMasterPreflight(db,actualRequest);
 const actualRevision=revisionOf(actualRequest,String(actualCard.catalogFingerprint)),actualKey=key(actualRevision);
 const manifest={...x.manifest,reviewKey:actualKey,sourceFingerprint:actualRequest.sourceFingerprint,sourceUpdatedAt:actualCard.sourceUpdatedAt,catalogFingerprint:actualCard.catalogFingerprint,occurrenceId:actualCard.occurrenceId,sourceSlug:actualCard.sourceSlug,masterProfession:x.manifest.masterProfession};
 const actualManifest=prior.actual_manifest??manifest;
 if(await rpc(db,"int009_social022_bind_actual",{p_id:id,p_revision:actualRevision,p_key:actualKey,p_manifest:actualManifest})!==true)throw Error("social022_slot_bind_failed");
 const result=await productionCompactAdvance(db,{request:actualRequest,revision:actualRevision,expiresAt:source.expiresAt,manifest:actualManifest});
 return {...result,revision:x.revision,reviewKey:x.manifest.reviewKey};
}
export async function productionAutoRelease(db:SupabaseClient,input:unknown){
 const o=object(input);if(!o||typeof o.eventId!=="string"||!uuid.test(o.eventId)||o.cleanupDone!==true)throw Error("social022_release_scope");
 const j=await jobRow(db,o.eventId);if(j.preview_revision!==o.revision||j.preview_key!==o.reviewKey||!j.actual_revision||!j.actual_key)throw Error("social022_release_scope");
 const result=await productionCompactRelease(db,{eventId:o.eventId,revision:j.actual_revision,reviewKey:j.actual_key,cleanupDone:true});
 if(!result.released||await rpc(db,"int009_social022_done",{p_id:o.eventId,p_revision:j.actual_revision,p_key:j.actual_key})!==true)throw Error("social022_release_failed");
 return {...result,revision:o.revision,reviewKey:o.reviewKey};
}

export async function productionAutoReject(db:SupabaseClient,input:unknown){
 const o=object(input),a=object(o?.moderation);
 if(!o||Object.keys(o).sort().join(",")!=="cleanupDone,eventId,moderation,reviewKey,revision"||o.cleanupDone!==true||typeof o.eventId!=="string"||!uuid.test(o.eventId)||!a||Object.keys(a).sort().join(",")!=="action,actor,callbackId,messageId"||a.actor!==actor||a.action!=="edit_requested"||typeof a.callbackId!=="string"||!/^[-a-zA-Z0-9_]{1,100}$/.test(a.callbackId)||typeof a.messageId!=="string"||!/^\d{1,15}$/.test(a.messageId))throw Error("social022_reject_scope");
 if(await rpc(db,"int009_social022_reject",{p_id:o.eventId,p_revision:o.revision,p_key:o.reviewKey,p_approval:a})!==true)throw Error("social022_reject_blocked");
 return {released:true,eventId:o.eventId,revision:o.revision,reviewKey:o.reviewKey};
}

export async function productionAutoReceipt(db:SupabaseClient,input:unknown){
 const o=object(input);
 if(!o||Object.keys(o).sort().join(",")!=="decisionId,eventId,previewId,reviewKey,revision"||typeof o.eventId!=="string"||!uuid.test(o.eventId)||typeof o.revision!=="string"||typeof o.reviewKey!=="string"||typeof o.previewId!=="string"||typeof o.decisionId!=="string"||!/^\d{1,12}$/.test(o.previewId)||!/^\d{1,12}$/.test(o.decisionId))throw Error("social022_receipt_scope");
 if(await rpc(db,"int009_social022_preview_receipt",{p_id:o.eventId,p_revision:o.revision,p_key:o.reviewKey,p_preview:o.previewId,p_decision:o.decisionId})!==true)throw Error("social022_receipt_blocked");
 return {received:true,eventId:o.eventId};
}

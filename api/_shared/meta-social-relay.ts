import {createHash} from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { readEnv,requireEnv } from "./env.js";
import { productionPilotDependencies,PILOT_ACTIVITY_ID } from "./instagram-city-poster-pilot.js";
import { PAGE_ID,IG_ID,productionCredentials,verifyMetaBindings,publishMetaPlacement,instagramContainerStatus,publishFinishedInstagramContainer,dueAt,removeMetaFeed,verifyPlacementAbsent,verifyMetaPlacementPresent,type Placement,type Receipt,type PublishResult } from "./meta-omnichannel-publisher.js";
import { runMetaExpiry,type ExpiryRow } from "./meta-omnichannel-expiry.js";
import { preparedMasterUrl, assertPreparedCaption } from "./meta-prepared-master.js";

export const RELAY_REVISION="social-002-approved-20261226";
export const RELAY_EXPIRY="2026-12-27T17:00:00.000Z";
const mediaRoot="https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/meta-social/olomouc/"+PILOT_ACTIVITY_ID+"/"+RELAY_REVISION+"/";
export const RELAY_CARD={caption:"Volejbal\n\nVolejbal v Olomouci\n\n27.12.2026 • 18:00\n\nPC Pískomil, Olomouc\n\n150 Kč\n\nhttps://go-irl.fun/e/"+PILOT_ACTIVITY_ID,imageUrl:mediaRoot+"feed.jpg",storyUrl:mediaRoot+"story.jpg",expiresAt:RELAY_EXPIRY};
export const RELAY_ORDER=["facebook_feed","instagram_feed","facebook_story","instagram_story"] as const;
export type RelayRow={event_id:string;revision:string;placement:Placement;status:string;event_expires_at:string;expires_at:string;upload_id:string|null;provider_id:string|null;created_at:string;updated_at:string};
export type RelayPatch={status:string;upload_id?:string;provider_id?:string;published_at?:string;expires_at?:string;removed_at?:string};
export type RelayDeps={
 list:()=>Promise<RelayRow[]>;
 checkCanonical:()=>Promise<void>;
 checkAsset:(placement:Placement)=>Promise<void>;
 preflight:()=>Promise<unknown>;
 update:(row:RelayRow,expected:string,patch:RelayPatch)=>Promise<boolean>;
 begin:(placement:Placement,journal:(uploadId:string)=>Promise<void>)=>Promise<PublishResult>;
 poll:(id:string)=>Promise<unknown>;
 finishIg:(id:string)=>Promise<Receipt>;
 verifyPresent:(p:Placement,id:string)=>Promise<boolean>;
};
const numericId=(v:unknown):v is string=>typeof v==="string"&&/^\d{5,30}$/.test(v);
function diagnostic(error:unknown,placement:Placement,stage:string){
 const message=error instanceof Error?error.message:"";
 const safe=/^(?:meta_provider:[a-z_]+:\d{3}:\d{1,10}:\d{1,10}|meta_transport:[a-z_]+|meta_[a-z_]+)$/.test(message)?message:"meta_unknown_failure";
 console.warn(JSON.stringify({event:"meta_social_relay_failure",placement,stage,code:safe}));
}
export type RelaySpec={eventId:string;revision:string;expiresAt:string;cpbotSelected?:Placement[];cpbotEnabled?:boolean};
const LEGACY_SPEC:RelaySpec={eventId:PILOT_ACTIVITY_ID,revision:RELAY_REVISION,expiresAt:RELAY_EXPIRY};
const exact=(r:RelayRow,s:RelaySpec)=>r.event_id===s.eventId&&r.revision===s.revision&&Date.parse(r.event_expires_at)===Date.parse(s.expiresAt);
const story=(p:Placement)=>p.endsWith("_story");
export async function verifyRelayImage(placement:Placement,fetcher:typeof fetch=fetch){
 const portrait=story(placement),url=portrait?RELAY_CARD.storyUrl:RELAY_CARD.imageUrl;
 const size=portrait?224098:188227;
 const expected=portrait?"bfa0a398cbbc24cff71f72ce1a70b624530ed9a9bedd205cb766560906e8d79b":"cccf0891aa76cce5edf0ded3bbc6a458c46f9922edc5422c1fbd9f48dfd891b2";
 const response=await fetcher(url,{redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!response.ok||!response.headers.get("content-type")?.startsWith("image/jpeg")||(response.headers.has("content-length")&&Number(response.headers.get("content-length"))!==size))throw new Error("meta_relay_asset_headers");
 const b=await response.arrayBuffer(); if(b.byteLength!==size)throw new Error("meta_relay_asset_size");
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
 if(hash!==expected)throw new Error("meta_relay_asset_changed");
}

// Owner-approved replacement, not a blind repost. Only queued or journaled exact
// containers may advance. The original pilot rows remain untouched for expiry.
export async function runSocialRelay(d:RelayDeps,now=Date.now(),spec:RelaySpec=LEGACY_SPEC,maxSteps=Infinity){
 const rows=await d.list();const result:Record<string,string>={};
 if(!rows.length)return result;
 // Only CPBot groups use the selected-placement gate. Legacy groups are unchanged.
 if(spec.cpbotSelected){
  const selected=spec.cpbotSelected;
  if(!selected.length||new Set(selected).size!==selected.length||
    rows.some(r=>!selected.includes(r.placement)&&(r.status!=="cancelled"||r.provider_id!==null||r.upload_id!==null)))
   throw Error("meta_cpbot_selection_invalid");
  if(spec.cpbotEnabled!==true)return Object.fromEntries(selected.map(p=>[p,"cpbot_disabled"]));
 }
 if(rows.length!==4||!RELAY_ORDER.every(p=>rows.filter(r=>r.placement===p&&exact(r,spec)).length===1))throw new Error("meta_relay_scope_invalid");
 let steps=0;
 for(const placement of RELAY_ORDER){
  const r=rows.find(x=>x.placement===placement)!;
  if(spec.cpbotSelected&&!spec.cpbotSelected.includes(placement)){result[placement]="cancelled";continue;}
  if((maxSteps!==Infinity||spec.cpbotSelected)&&((r.status==="published"&&!/^\d{5,30}(?:_\d{5,30})?$/.test(r.provider_id??""))||
    ["removed","expired_verified"].includes(r.status))){result[placement]="invalid_or_retired_receipt";if(spec.cpbotSelected)continue;break;}
  if(r.status==="published"||r.status==="removed"||r.status==="expired_verified"){result[placement]=r.status;continue;}
  // In fast mode one unfinished placement per request, so a provider or DB
  // timeout cannot keep a single invocation open across the whole packet.
  if(maxSteps!==Infinity&&r.status==="cancelled"){result[placement]=r.status;if(r.provider_id)break;continue;}
  // A blocked CPBot placement does not consume the fast-send budget or block siblings.
  if(spec.cpbotSelected&&!["queued","uploaded","published_pending_verification"].includes(r.status)){
   if(r.status==="claimed"&&now-Date.parse(r.updated_at)>900000){
    await d.update(r,"claimed",{status:"needs_review"});result[placement]="needs_review";
   }else result[placement]=r.status;
   continue;
  }
  if(steps>=maxSteps)break;
  steps++;
  if(r.status==="published_pending_verification"){
   if(r.provider_id){try{if(await d.verifyPresent(placement,r.provider_id)&&await d.update(r,r.status,{status:"published"})){result[placement]="published";continue;}}catch(error){diagnostic(error,placement,"readback");/* no repeat POST */}}
   result[placement]="published_pending_verification";if(spec.cpbotSelected)continue;break;
  }
  if(r.status==="claimed"&&now-Date.parse(r.updated_at)>900000){await d.update(r,"claimed",{status:"needs_review"});result[placement]="needs_review";if(spec.cpbotSelected)continue;break;}
  const current=()=>now+Date.now()-started; const started=Date.now();
  const expired=()=>Date.parse(spec.expiresAt)<=current()||(story(placement)&&Date.parse(spec.expiresAt)-current()<86400000);
  if(expired()){if(["queued","uploaded"].includes(r.status))await d.update(r,r.status,{status:"cancelled"});result[placement]="cancelled";continue;}
  if(r.status!=="queued"&&r.status!=="uploaded"){result[placement]=r.status;if(spec.cpbotSelected)continue;break;}
  try{await d.checkCanonical();}catch(error){diagnostic(error,placement,"prerequisite");result[placement]="prerequisite_pending";break;}
  try{await d.checkAsset(placement);}catch(error){diagnostic(error,placement,"prerequisite");result[placement]="prerequisite_pending";if(spec.cpbotSelected)continue;break;}
  try{await d.preflight();}catch(error){diagnostic(error,placement,"prerequisite");result[placement]="prerequisite_pending";break;}
  const claimFrom=r.status;
  if(r.status==="uploaded"){
   if(!placement.startsWith("instagram_")||!numericId(r.upload_id)){await d.update(r,"uploaded",{status:"needs_review"});result[placement]="needs_review";if(spec.cpbotSelected)continue;break;}
   let state:unknown;
   try{state=await d.poll(r.upload_id);}catch(error){diagnostic(error,placement,"poll");result[placement]="uploaded";if(spec.cpbotSelected)continue;break;}
   if(state==="IN_PROGRESS"){if(current()-Date.parse(r.created_at)>3600000){await d.update(r,"uploaded",{status:"needs_review"});result[placement]="needs_review";}else result[placement]="uploaded";if(spec.cpbotSelected)continue;break;}
   if(state!=="FINISHED"){await d.update(r,"uploaded",{status:"needs_review"});result[placement]="needs_review";if(spec.cpbotSelected)continue;break;}
  }
  if(!await d.update(r,claimFrom,{status:"claimed"})){result[placement]="already_claimed";if(spec.cpbotSelected)continue;break;}
  let journaled=r.upload_id;
  try{
   if(expired())throw new Error("meta_relay_expired");
   const receipt=claimFrom==="uploaded"?await d.finishIg(r.upload_id!):await d.begin(placement,async id=>{
    if(!numericId(id))throw new Error("meta_relay_invalid_upload");
    const next=placement.startsWith("instagram_")?"uploaded":"claimed";
    if(!await d.update({...r,status:"claimed",upload_id:journaled},"claimed",{status:next,upload_id:id}))throw new Error("meta_relay_journal_failed");
    journaled=id;
   });
   if("pending" in receipt){if(receipt.uploadId!==journaled)throw new Error("meta_relay_container_mismatch");result[placement]="uploaded";if(spec.cpbotSelected)continue;break;}
   if(receipt.uploadId!==journaled||!receipt.providerId)throw new Error("meta_relay_receipt_mismatch");
   const publishedAt=new Date(current()).toISOString();
   if(!await d.update({...r,status:"claimed",upload_id:journaled},"claimed",{status:"published_pending_verification",provider_id:receipt.providerId,published_at:publishedAt,expires_at:dueAt(placement,publishedAt,spec.expiresAt)}))throw new Error("meta_relay_receipt_write_failed");
   // Acknowledged receipt first; a lost readback can never cause another POST.
   try{
    if(await d.verifyPresent(placement,receipt.providerId)&&await d.update({...r,status:"published_pending_verification",provider_id:receipt.providerId,upload_id:journaled},"published_pending_verification",{status:"published"})){result[placement]="published";continue;}
   }catch(error){diagnostic(error,placement,"readback");/* safely pending */}
   result[placement]="published_pending_verification";if(spec.cpbotSelected)continue;break;
  }catch(error){
   diagnostic(error,placement,"publication");
   // Ambiguity after a provider POST is never retried automatically. A journaled
   // IG container is eligible for polling only when begin returned pending.
   await d.update({...r,upload_id:journaled},"claimed",{status:"needs_review"}).catch(()=>undefined);
   if(placement.startsWith("instagram_"))await d.update({...r,upload_id:journaled},"uploaded",{status:"needs_review"}).catch(()=>undefined);
   result[placement]="needs_review";if(spec.cpbotSelected)continue;break;
  }
 }
 return result;
}


export type ApprovedManifest={reviewKey:string;locale:string;caption:string;sourceUpdatedAt:string;feedSha256:string;storySha256:string;approvedAt:string;sourceKind?:'activity'|'event'|'offer'|'afisha'|'master'|'movie';sourceSlug?:string;occurrenceId?:string;sourceFingerprint?:string;preparedFeed?:true;masterProfession?:string;catalogFingerprint?:string;cpbot_manifest_sha256?:string;cpbot_approval_id?:string;cpbot_selected_placements?:Placement[];cpbot_target_map?:Partial<Record<Placement,string>>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
export function approvedActivityCard(spec:RelaySpec,m:ApprovedManifest){
 if(!uuid.test(spec.eventId)||!/^social-003-[a-z0-9-]{8,48}$/.test(spec.revision)||
 !/^s0review-[0-9]{1,20}$/.test(m.reviewKey)||!["ru","uk","cs","en","pl","sk"].includes(m.locale)||
 !m.caption||m.caption.length>2200||!digest.test(m.feedSha256)||(m.preparedFeed===true?m.storySha256!=="":!digest.test(m.storySha256))||
 !Number.isFinite(Date.parse(m.sourceUpdatedAt))||!Number.isFinite(Date.parse(m.approvedAt))||
 !Number.isFinite(Date.parse(spec.expiresAt))||Date.parse(m.approvedAt)>=Date.parse(spec.expiresAt))throw Error("meta_relay_manifest_invalid");
 const isEvent=m.sourceKind==="event"||m.sourceKind==="afisha";
 const isOffer=m.sourceKind==="offer",isMaster=m.sourceKind==="master",isMovie=m.sourceKind==="movie";
 if(m.sourceKind!==undefined&&m.sourceKind!=="activity"&&!isEvent&&!isOffer&&!isMaster&&!isMovie)throw Error("meta_relay_invalid_source_kind");
 if((isEvent||isOffer||isMaster||isMovie)&&(!/^[a-z0-9][a-z0-9-]{1,119}$/.test(m.sourceSlug??"")||!uuid.test(m.occurrenceId??"")||!digest.test(m.sourceFingerprint??"")))throw Error("meta_relay_exhibition_manifest_invalid");
 if(isMovie&&!uuid.test(m.sourceSlug??""))throw Error("meta_relay_movie_manifest_invalid");
 const prepared=m.preparedFeed===true;
 if((m.preparedFeed!==undefined&&!prepared)|| (prepared&&(!isMaster||!digest.test(m.catalogFingerprint??"")||!/^social-003-prepared-[a-f0-9]{32}$/.test(spec.revision)))||
   (!prepared&&(m.masterProfession!==undefined||m.catalogFingerprint!==undefined)))throw Error("meta_relay_prepared_master_invalid");
 const canonical=isMaster?(prepared?preparedMasterUrl(m.masterProfession,m.sourceSlug,m.locale):"https://go-irl.fun/beauty/"+m.sourceSlug):isMovie?"https://go-irl.fun/city-posters?movie="+m.sourceSlug+"&city=olomouc":isOffer?"https://go-irl.fun/offers?event="+m.sourceSlug+"&city=olomouc":isEvent?"https://go-irl.fun/city-posters?detail="+m.sourceSlug:"https://go-irl.fun/e/"+spec.eventId;
 if(!m.caption.split(/\s+/).includes(canonical))throw Error("meta_relay_caption_link_invalid");
 if(prepared)assertPreparedCaption(m.caption,canonical);
 const base="https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/meta-social/olomouc/"+spec.eventId+"/"+spec.revision+"/";
 return {caption:m.caption,imageUrl:base+"feed.jpg",storyUrl:prepared?undefined:base+"story.jpg",expiresAt:spec.expiresAt,facebookFeedLink:isMaster?canonical+"?source=facebook&medium=post":(isEvent||isOffer||isMovie)?canonical+"&source=facebook&medium=post":canonical+"/"+m.locale+"?source=facebook&medium=post"};
}
export async function verifyApprovedActivityAsset(spec:RelaySpec,m:ApprovedManifest,p:Placement,fetcher:typeof fetch=fetch){
 const card=approvedActivityCard(spec,m),portrait=story(p);if(portrait&&m.preparedFeed===true)throw Error("meta_prepared_feed_story_disabled");const url=portrait?card.storyUrl:card.imageUrl; if(!url)throw Error("meta_relay_asset_missing");
 const expected=portrait?m.storySha256:m.feedSha256;
 const resp=await fetcher(url,{redirect:"error",signal:AbortSignal.timeout(8000)});
 const n=Number(resp.headers.get("content-length")||0);
 if(!resp.ok||!resp.headers.get("content-type")?.startsWith("image/jpeg")||n>8000000)throw Error("meta_relay_asset_headers");
 const b=await resp.arrayBuffer();
 if(b.byteLength<4||b.byteLength>8000000||(n&&n!==b.byteLength))throw Error("meta_relay_asset_size");
 const bytes=new Uint8Array(b);
 if(bytes[0]!==255||bytes[1]!==216)throw Error("meta_relay_not_jpeg");
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
 if(hash!==expected)throw Error("meta_relay_asset_changed");
}

export type FastRelayTarget={eventId:string;revision:string;reviewKey:string};
export type ApprovedRelayRow=RelayRow&{approval_manifest:ApprovedManifest};
export function parseFastRelayTarget(value:unknown):FastRelayTarget|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length!==3||typeof v.eventId!=="string"||!uuid.test(v.eventId)||
  typeof v.revision!=="string"||!/^social-003-[a-z0-9-]{8,48}$/.test(v.revision)||
  typeof v.reviewKey!=="string"||!/^s0review-[0-9]{1,20}$/.test(v.reviewKey))return null;
 return {eventId:v.eventId,revision:v.revision,reviewKey:v.reviewKey};
}
export function assertPreparedFeedScope(rows:RelayRow[],m:ApprovedManifest){
 if(m.preparedFeed===true&&(!rows.length||rows.length!==4||!RELAY_ORDER.every(p=>rows.filter(r=>r.placement===p).length===1)||
    rows.some(r=>story(r.placement)&&(r.status!=="cancelled"||r.provider_id!==null||r.upload_id!==null))))
  throw Error("meta_prepared_feed_story_scope_invalid");
}
/** CPBot can only use the existing verified Olomouc page/account and owner-selected placements. */
export function assertCpbotRelayScope(rows:RelayRow[],m:ApprovedManifest,revision:string):Placement[]|undefined {
 const marked=revision.startsWith("social-003-cpbot-")||m.cpbot_manifest_sha256!==undefined||
  m.cpbot_approval_id!==undefined||m.cpbot_selected_placements!==undefined||m.cpbot_target_map!==undefined;
 if(!marked)return undefined;
 const selected=m.cpbot_selected_placements,map=m.cpbot_target_map;
 if(!/^social-003-cpbot-[a-f0-9]{32}$/.test(revision)||!digest.test(m.cpbot_manifest_sha256??"")||
  !uuid.test(m.cpbot_approval_id??"")||!Array.isArray(selected)||selected.length<1||selected.length>4||
  new Set(selected).size!==selected.length||!selected.every(p=>RELAY_ORDER.includes(p))||!map||
  Object.keys(map).length!==selected.length||rows.length!==4||
  !RELAY_ORDER.every(p=>rows.filter(r=>r.placement===p).length===1)||
  rows.some(r=>!selected.includes(r.placement)&&(r.status!=="cancelled"||r.provider_id!==null||r.upload_id!==null))||
  !selected.every(p=>map[p]===((p.startsWith("facebook")?"facebook:"+PAGE_ID:"instagram:"+IG_ID)+":"+(story(p)?"story":"feed"))))
  throw Error("meta_cpbot_scope_invalid");
 return selected;
}

export function assertFastRelayScope(rows:ApprovedRelayRow[],target:FastRelayTarget){
 const first=rows[0];
 if(!first?.approval_manifest||first.approval_manifest.reviewKey!==target.reviewKey||
  rows.length!==4||!RELAY_ORDER.every(p=>rows.filter(r=>r.placement===p).length===1)||
  rows.some(r=>r.event_id!==target.eventId||r.revision!==target.revision||
   r.event_expires_at!==first.event_expires_at||JSON.stringify(r.approval_manifest)!==JSON.stringify(first.approval_manifest)))
  throw Error("meta_relay_fast_scope_invalid");
 return first;
}
export function summarizeFastRelay(rows:ApprovedRelayRow[],target:FastRelayTarget,results:Record<string,string>){
 assertFastRelayScope(rows,target);
 const exactPublished=(r:RelayRow)=>r.status==="published"&&typeof r.provider_id==="string"&&/^\d{5,30}(?:_\d{5,30})?$/.test(r.provider_id);
 const cancelled=(r:RelayRow)=>r.status==="cancelled"&&!r.provider_id;
 const selected=assertCpbotRelayScope(rows,rows[0].approval_manifest,target.revision);
 const published=rows.filter(exactPublished).length;
 const terminal=(selected?selected.every(p=>rows.some(r=>r.placement===p&&exactPublished(r))):published===4)||rows.some(r=>r.status==="needs_review")||rows.every(cancelled)||
  rows.filter(r=>!story(r.placement)).every(exactPublished)&&rows.filter(r=>story(r.placement)).every(cancelled);
 const next=RELAY_ORDER.filter(p=>!selected||selected.includes(p)).map(p=>rows.find(r=>r.placement===p)!).find(r=>!exactPublished(r)&&!cancelled(r));
 // Fail closed: no fast loop on prerequisites, removed/invalid receipts,
 // unknown states or incomplete mixed cancellation. The durable scheduler
 // handles deferred jobs independently; only verified terminal rows can report.
 let state:"terminal"|"continue"|"deferred"="deferred",retryAfterSeconds=0;
 if(terminal)state="terminal";
 else if(next&&["queued","uploaded","claimed","published_pending_verification"].includes(next.status)&&
  !Object.values(results).includes("prerequisite_pending")&&!Object.values(results).includes("cpbot_disabled")){
  state="continue";
  // Immediately advance a verified placement; poll provider readiness at a
  // conservative interval. A concurrent claim/readback is also read-only wait.
  retryAfterSeconds=next.status==="queued"&&!Object.values(results).includes("already_claimed")?0:15;
 }
 return {fast:true as const,...target,state,published,retryAfterSeconds};
}

// The relay is scheduled every 15 minutes; published master posts are rechecked
// only by the first run of each hour. Publication still checks its own source.
export const isMasterReconcileRun=(now=new Date())=>now.getUTCMinutes()<15;

export async function runProductionMetaSocialRelay(target?:FastRelayTarget){
 if(target&&!parseFastRelayTarget(target))throw Error("meta_relay_fast_scope_invalid");
 if(readEnv("VERCEL_ENV")!=="production"||readEnv("META_PILOT_EXPIRY_ENABLED")!=="true")return {disabled:true};
 const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
 const table=()=>db.from("int009_meta_social_relay");
 const list=async()=>{
  const {data,error}=await table().select("event_id,revision,placement,status,event_expires_at,expires_at,upload_id,provider_id,created_at,updated_at").eq("event_id",PILOT_ACTIVITY_ID).eq("revision",RELAY_REVISION);
  if(error?.code==="42P01"||error?.code==="PGRST205")return [];
  if(error)throw new Error("meta_relay_queue_unavailable");return data as RelayRow[];
 };
 const update=async(r:RelayRow,expected:string,patch:RelayPatch)=>{
  let q=table().update({...patch,updated_at:new Date().toISOString()}).eq("event_id",r.event_id).eq("revision",r.revision).eq("placement",r.placement).eq("status",expected).eq("event_expires_at",r.event_expires_at);
  q=r.provider_id?q.eq("provider_id",r.provider_id):q.is("provider_id",null);
  q=r.upload_id?q.eq("upload_id",r.upload_id):q.is("upload_id",null);
  const {data,error}=await q.select("event_id").maybeSingle();if(error)throw new Error("meta_relay_update_failed");return !!data;
 };
 const loadGenericGroup=async(group:{event_id:string;revision:string},fastTarget?:FastRelayTarget)=>{
  const query=()=>table().select("event_id,revision,placement,status,event_expires_at,expires_at,upload_id,provider_id,created_at,updated_at,approval_manifest").eq("event_id",group.event_id).eq("revision",group.revision);
  const load=async()=>{const {data,error}=await query();if(error||!data)throw Error("meta_relay_generic_read_failed");return data as ApprovedRelayRow[];};
  const rows=await load();
  const first=fastTarget?assertFastRelayScope(rows,fastTarget):rows[0];if(!first||!first.approval_manifest||rows.length!==4)throw Error("meta_relay_generic_manifest_missing");
  const spec:RelaySpec={eventId:first.event_id,revision:first.revision,expiresAt:first.event_expires_at};
  const m=first.approval_manifest;
  if(rows.some(row=>JSON.stringify(row.approval_manifest)!==JSON.stringify(m)||!exact(row,spec)))throw Error("meta_relay_generic_manifest_mismatch");
  const selected=assertCpbotRelayScope(rows,m,spec.revision);
  if(selected){spec.cpbotSelected=selected;spec.cpbotEnabled=readEnv("CPBOT_META_ENABLED")==="true";}
  const card=approvedActivityCard(spec,m);
  assertPreparedFeedScope(rows,m);
  const key=spec.eventId+":"+spec.revision;
  const checkedLoad=async()=>{
   const fresh=await load();
   if(fastTarget&&(assertFastRelayScope(fresh,fastTarget).approval_manifest.reviewKey!==m.reviewKey||
    fresh.some(row=>JSON.stringify(row.approval_manifest)!==JSON.stringify(m)||!exact(row,spec))))
    throw Error("meta_relay_fast_scope_invalid");
   if(spec.cpbotSelected)assertCpbotRelayScope(fresh,m,spec.revision);
   return fresh;
  };
  const deps:RelayDeps={
   list:fastTarget?checkedLoad:load,
   checkCanonical:async()=>{
    if(m.sourceKind==="event"||m.sourceKind==="afisha"||m.sourceKind==="offer"||m.sourceKind==="movie"||m.sourceKind==="master"){
     const {data,error}=m.sourceKind==="event"?await db.rpc("int009_social_006_exhibitions",{p_event_id:spec.eventId}):m.sourceKind==="master"?await db.rpc(m.preparedFeed===true?"int009_social_017_prepared_feed_source":"int009_social_008_masters",{p_event_id:spec.eventId}):m.sourceKind==="movie"?await db.rpc("int009_social_008_cinema",{p_event_id:spec.eventId}):await db.rpc("int009_social_007_city_posters",{p_kind:m.sourceKind,p_event_id:spec.eventId});
     const source=data?.[0]?.card;
     if(error||!Array.isArray(data)||data.length!==1||!source||source.id!==spec.eventId||source.kind!==m.sourceKind||source.legacyRetired!==true||
       source.sourceFingerprint!==m.sourceFingerprint||source.sourceSlug!==m.sourceSlug||source.occurrenceId!==m.occurrenceId||
       Date.parse(source.sourceUpdatedAt)!==Date.parse(m.sourceUpdatedAt)||Date.parse(source.expiresAt)!==Date.parse(spec.expiresAt))
      throw Error("meta_relay_exhibition_source_changed");
     if(m.preparedFeed===true){
      if(source.lifetime===true&&(typeof source.ownerCaptionSha256!=="string"||createHash("sha256").update(m.caption).digest("hex")!==source.ownerCaptionSha256))throw Error("meta_relay_prepared_master_caption_changed");
      const evidence=await db.rpc("int009_social_017_manual_master_evidence",{p_campaign_id:spec.eventId});
      const e=evidence.data?.[0];
      if(evidence.error||!Array.isArray(evidence.data)||evidence.data.length!==1||
         e?.campaign_id!==spec.eventId||e?.profile_id!==source.profileId||e?.service_id!==m.occurrenceId||
         e?.profession!==m.masterProfession||e?.catalog_fingerprint!==m.catalogFingerprint||e?.feed_sha256!==m.feedSha256)
        throw Error("meta_relay_prepared_master_changed");
     }

     return;
    }
    const {data,error}=await db.from("activities").select("id").eq("id",spec.eventId).eq("city_id","olomouc").eq("visibility","public").eq("updated_at",m.sourceUpdatedAt).maybeSingle();if(error||!data)throw Error("meta_relay_generic_source_changed");
   },
   checkAsset:p=>verifyApprovedActivityAsset(spec,m,p),preflight:()=>verifyMetaBindings(productionCredentials()),update,
   begin:(p,journal)=>publishMetaPlacement(productionCredentials(),card,p,journal),poll:id=>instagramContainerStatus(productionCredentials(),id),
   finishIg:id=>publishFinishedInstagramContainer(productionCredentials(),id),verifyPresent:(p,id)=>verifyMetaPlacementPresent(productionCredentials(),p,id,fetch,p==="facebook_feed"?card.facebookFeedLink:undefined)
  };
  return {spec,key,deps,load:fastTarget?checkedLoad:load};
 };
 if(target){
  // Targeted invocation has no access to legacy, expiry or any other queue
  // candidate. Only the previously enqueued, immutable approval may advance.
  const group=await loadGenericGroup({event_id:target.eventId,revision:target.revision},target);
  const results=await runSocialRelay(group.deps,Date.now(),group.spec,1);
  return summarizeFastRelay(await group.load(),target,results);
 }
 // Expiry runs before any new publication; separate revision protects old receipts.
 const expiry=await runMetaExpiry({
  list:async now=>{const {data,error}=await table().select("event_id,placement,status,provider_id,expires_at,published_at").eq("event_id",PILOT_ACTIVITY_ID).eq("revision",RELAY_REVISION).in("status",["published","published_pending_verification"]).lte("expires_at",now).limit(4);if(error?.code==="42P01"||error?.code==="PGRST205")return [];if(error)throw new Error("meta_relay_expiry_unavailable");return (data??[]).map(r=>({...r,status:"published"})) as ExpiryRow[];},
  claim:async r=>{const {data,error}=await table().update({status:"removing"}).eq("event_id",r.event_id).eq("revision",RELAY_REVISION).eq("placement",r.placement).in("status",["published","published_pending_verification"]).eq("provider_id",r.provider_id).eq("expires_at",r.expires_at).select("event_id").maybeSingle();if(error)throw new Error("meta_relay_expiry_claim_failed");return !!data;},
  remove:r=>{if(r.placement!=="facebook_feed"&&r.placement!=="instagram_feed")throw new Error("meta_relay_remove_invalid");return removeMetaFeed(productionCredentials(),r.placement,{providerId:r.provider_id},r.expires_at);},
  verifyAbsent:r=>verifyPlacementAbsent(productionCredentials(),r.placement,r.provider_id),
  finish:async(r,status)=>{const {data,error}=await table().update({status,...(status==="needs_review"?{}:{removed_at:new Date().toISOString()})}).eq("event_id",r.event_id).eq("revision",RELAY_REVISION).eq("placement",r.placement).eq("status","removing").eq("provider_id",r.provider_id).select("event_id").maybeSingle();if(error||!data)throw new Error("meta_relay_expiry_receipt_failed");}
 });
 const results=await runSocialRelay({list,checkCanonical:async()=>{const card=await productionPilotDependencies(PILOT_ACTIVITY_ID).loadCard();if(Date.parse(card.expiresAt)!==Date.parse(RELAY_EXPIRY))throw new Error("meta_relay_source_changed");},checkAsset:verifyRelayImage,preflight:()=>verifyMetaBindings(productionCredentials()),update,begin:(p,journal)=>publishMetaPlacement(productionCredentials(),RELAY_CARD,p,journal),poll:id=>instagramContainerStatus(productionCredentials(),id),finishIg:id=>publishFinishedInstagramContainer(productionCredentials(),id),verifyPresent:(p,id)=>verifyMetaPlacementPresent(productionCredentials(),p,id)});

 // Revocation/source changes of an explicitly opted-in master campaign may make existing feeds due.
 // Only scheduled invocation reconciles campaign scope; fast exact target returns above.
 if(isMasterReconcileRun()){
  const masterReconcile=await db.rpc("int009_social_008_reconcile_master");
  if(masterReconcile.error&&!(["42883","PGRST202"].includes(masterReconcile.error.code)))throw Error("meta_relay_master_reconcile_failed");
  const preparedReconcile=await db.rpc("int009_social_017_reconcile_prepared");
  if(preparedReconcile.error&&!(["42883","PGRST202"].includes(preparedReconcile.error.code)))throw Error("meta_relay_prepared_reconcile_failed");
 }
 // Generic approved activity revisions share the same ledger and runtime. Legacy
 // processing above is deliberately unchanged. No manifest = no new Graph POST.
 const due=await table().select("event_id,revision").not("approval_manifest","is",null)
  .in("status",["published","published_pending_verification"]).lte("expires_at",new Date().toISOString()).order("expires_at",{ascending:true}).limit(8);
 if(due.error?.code==="42703"||due.error?.code==="PGRST204")return {results,expiry,generic:"migration_pending"};
 if(due.error)throw Error("meta_relay_generic_expiry_queue_unavailable");
 const generic=await table().select("event_id,revision").not("approval_manifest","is",null)
   .in("status",["queued","claimed","uploaded","published_pending_verification"]).order("created_at",{ascending:true}).limit(4);
 if(generic.error)throw Error("meta_relay_generic_queue_unavailable");
 const groups=[...new Map([...(due.data??[]),...(generic.data??[]).slice(0,1)].map(row=>[row.event_id+":"+row.revision,row])).values()];
 const genericResults:Record<string,unknown>={};
 // Due expirations are not starved by the next awaiting publication. One new group per tick.
 for(const group of groups){
  const {spec,key,deps}=await loadGenericGroup(group);
  const genericExpiry=await runMetaExpiry({
   list:async now=>{const {data,error}=await table().select("event_id,placement,status,provider_id,expires_at,published_at").eq("event_id",spec.eventId).eq("revision",spec.revision).in("status",["published","published_pending_verification"]).lte("expires_at",now);if(error)throw Error("meta_relay_generic_expiry_read");return (data??[]).map(r=>({...r,status:"published"})) as ExpiryRow[];},
   claim:async r=>{const {data,error}=await table().update({status:"removing",updated_at:new Date().toISOString()}).eq("event_id",spec.eventId).eq("revision",spec.revision).eq("placement",r.placement).in("status",["published","published_pending_verification"]).eq("provider_id",r.provider_id).eq("expires_at",r.expires_at).select("event_id").maybeSingle();if(error)throw Error("meta_relay_generic_expiry_claim");return !!data;},
   remove:r=>{if(r.placement!=="facebook_feed"&&r.placement!=="instagram_feed")throw Error("meta_relay_remove_invalid");return removeMetaFeed(productionCredentials(),r.placement,{providerId:r.provider_id},r.expires_at);},
   verifyAbsent:r=>verifyPlacementAbsent(productionCredentials(),r.placement,r.provider_id),
   finish:async(r,status)=>{const {data,error}=await table().update({status,updated_at:new Date().toISOString(),...(status==="needs_review"?{}:{removed_at:new Date().toISOString()})}).eq("event_id",spec.eventId).eq("revision",spec.revision).eq("placement",r.placement).eq("status","removing").eq("provider_id",r.provider_id).select("event_id").maybeSingle();if(error||!data)throw Error("meta_relay_generic_expiry_finish");}
  });
  const shouldPublish=generic.data?.[0]?.event_id===spec.eventId&&generic.data?.[0]?.revision===spec.revision;
  const genericPublish=shouldPublish?await runSocialRelay(deps,Date.now(),spec):{};
  genericResults[key]={results:genericPublish,expiry:genericExpiry};
 }
 // Existing scheduler only: prepare one consented source pair after all due expiry/publication work.
 // The exact fast callback branch returns earlier and cannot enroll another master.
 let masterLaunch:unknown={status:"deferred"};
 try { const {productionMasterLaunch}=await import("./meta-master-launch.js");masterLaunch=await productionMasterLaunch(db); }
 catch { console.warn(JSON.stringify({event:"master_launch_preparation_deferred"})); }
 return {results,expiry,genericResults,masterLaunch};
}

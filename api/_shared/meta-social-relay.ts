import { createClient } from "@supabase/supabase-js";
import { readEnv,requireEnv } from "./env.js";
import { productionPilotDependencies,PILOT_ACTIVITY_ID } from "./instagram-city-poster-pilot.js";
import { productionCredentials,verifyMetaBindings,publishMetaPlacement,instagramContainerStatus,publishFinishedInstagramContainer,dueAt,removeMetaFeed,verifyPlacementAbsent,verifyMetaPlacementPresent,type Placement,type Receipt,type PublishResult } from "./meta-omnichannel-publisher.js";
import { runMetaExpiry,type ExpiryRow } from "./meta-omnichannel-expiry.js";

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
const exact=(r:RelayRow)=>r.event_id===PILOT_ACTIVITY_ID&&r.revision===RELAY_REVISION&&Date.parse(r.event_expires_at)===Date.parse(RELAY_EXPIRY);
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
export async function runSocialRelay(d:RelayDeps,now=Date.now()){
 const rows=await d.list();const result:Record<string,string>={};
 if(!rows.length)return result;
 if(rows.length!==4||!RELAY_ORDER.every(p=>rows.filter(r=>r.placement===p&&exact(r)).length===1))throw new Error("meta_relay_scope_invalid");
 for(const placement of RELAY_ORDER){
  const r=rows.find(x=>x.placement===placement)!;
  if(r.status==="published"||r.status==="removed"||r.status==="expired_verified"){result[placement]=r.status;continue;}
  if(r.status==="published_pending_verification"){
   if(r.provider_id){try{if(await d.verifyPresent(placement,r.provider_id)&&await d.update(r,r.status,{status:"published"})){result[placement]="published";continue;}}catch{/* readback retries only, no repeat POST */}}
   result[placement]="published_pending_verification";break;
  }
  if(r.status==="claimed"&&now-Date.parse(r.updated_at)>900000){await d.update(r,"claimed",{status:"needs_review"});result[placement]="needs_review";break;}
  const current=()=>now+Date.now()-started; const started=Date.now();
  const expired=()=>Date.parse(RELAY_EXPIRY)<=current()||(story(placement)&&Date.parse(RELAY_EXPIRY)-current()<86400000);
  if(expired()){if(["queued","uploaded"].includes(r.status))await d.update(r,r.status,{status:"cancelled"});result[placement]="cancelled";continue;}
  if(r.status!=="queued"&&r.status!=="uploaded"){result[placement]=r.status;break;}
  try{await d.checkCanonical();await d.checkAsset(placement);await d.preflight();}catch{result[placement]="prerequisite_pending";break;}
  const claimFrom=r.status;
  if(r.status==="uploaded"){
   if(!placement.startsWith("instagram_")||!numericId(r.upload_id)){await d.update(r,"uploaded",{status:"needs_review"});result[placement]="needs_review";break;}
   let state:unknown;
   try{state=await d.poll(r.upload_id);}catch{result[placement]="uploaded";break;}
   if(state==="IN_PROGRESS"){if(current()-Date.parse(r.created_at)>3600000){await d.update(r,"uploaded",{status:"needs_review"});result[placement]="needs_review";}else result[placement]="uploaded";break;}
   if(state!=="FINISHED"){await d.update(r,"uploaded",{status:"needs_review"});result[placement]="needs_review";break;}
  }
  if(!await d.update(r,claimFrom,{status:"claimed"})){result[placement]="already_claimed";break;}
  let journaled=r.upload_id;
  try{
   if(expired())throw new Error("meta_relay_expired");
   const receipt=claimFrom==="uploaded"?await d.finishIg(r.upload_id!):await d.begin(placement,async id=>{
    if(!numericId(id))throw new Error("meta_relay_invalid_upload");
    const next=placement.startsWith("instagram_")?"uploaded":"claimed";
    if(!await d.update({...r,status:"claimed",upload_id:journaled},"claimed",{status:next,upload_id:id}))throw new Error("meta_relay_journal_failed");
    journaled=id;
   });
   if("pending" in receipt){if(receipt.uploadId!==journaled)throw new Error("meta_relay_container_mismatch");result[placement]="uploaded";break;}
   if(receipt.uploadId!==journaled||!receipt.providerId)throw new Error("meta_relay_receipt_mismatch");
   const publishedAt=new Date(current()).toISOString();
   if(!await d.update({...r,status:"claimed",upload_id:journaled},"claimed",{status:"published_pending_verification",provider_id:receipt.providerId,published_at:publishedAt,expires_at:dueAt(placement,publishedAt,RELAY_EXPIRY)}))throw new Error("meta_relay_receipt_write_failed");
   // Acknowledged receipt first; a lost readback can never cause another POST.
   try{
    if(await d.verifyPresent(placement,receipt.providerId)&&await d.update({...r,status:"published_pending_verification",provider_id:receipt.providerId,upload_id:journaled},"published_pending_verification",{status:"published"})){result[placement]="published";continue;}
   }catch{/* safely pending */}
   result[placement]="published_pending_verification";break;
  }catch{
   // Ambiguity after a provider POST is never retried automatically. A journaled
   // IG container is eligible for polling only when begin returned pending.
   await d.update({...r,upload_id:journaled},"claimed",{status:"needs_review"}).catch(()=>undefined);
   if(placement.startsWith("instagram_"))await d.update({...r,upload_id:journaled},"uploaded",{status:"needs_review"}).catch(()=>undefined);
   result[placement]="needs_review";break;
  }
 }
 return result;
}

export async function runProductionMetaSocialRelay(){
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
 // Expiry runs before any new publication; separate revision protects old receipts.
 const expiry=await runMetaExpiry({
  list:async now=>{const {data,error}=await table().select("event_id,placement,status,provider_id,expires_at,published_at").eq("event_id",PILOT_ACTIVITY_ID).eq("revision",RELAY_REVISION).in("status",["published","published_pending_verification"]).lte("expires_at",now).limit(4);if(error?.code==="42P01"||error?.code==="PGRST205")return [];if(error)throw new Error("meta_relay_expiry_unavailable");return (data??[]).map(r=>({...r,status:"published"})) as ExpiryRow[];},
  claim:async r=>{const {data,error}=await table().update({status:"removing"}).eq("event_id",r.event_id).eq("revision",RELAY_REVISION).eq("placement",r.placement).in("status",["published","published_pending_verification"]).eq("provider_id",r.provider_id).eq("expires_at",r.expires_at).select("event_id").maybeSingle();if(error)throw new Error("meta_relay_expiry_claim_failed");return !!data;},
  remove:r=>{if(r.placement!=="facebook_feed"&&r.placement!=="instagram_feed")throw new Error("meta_relay_remove_invalid");return removeMetaFeed(productionCredentials(),r.placement,{providerId:r.provider_id},r.expires_at);},
  verifyAbsent:r=>verifyPlacementAbsent(productionCredentials(),r.placement,r.provider_id),
  finish:async(r,status)=>{const {data,error}=await table().update({status,...(status==="needs_review"?{}:{removed_at:new Date().toISOString()})}).eq("event_id",r.event_id).eq("revision",RELAY_REVISION).eq("placement",r.placement).eq("status","removing").eq("provider_id",r.provider_id).select("event_id").maybeSingle();if(error||!data)throw new Error("meta_relay_expiry_receipt_failed");}
 });
 const results=await runSocialRelay({list,checkCanonical:async()=>{const card=await productionPilotDependencies(PILOT_ACTIVITY_ID).loadCard();if(Date.parse(card.expiresAt)!==Date.parse(RELAY_EXPIRY))throw new Error("meta_relay_source_changed");},checkAsset:verifyRelayImage,preflight:()=>verifyMetaBindings(productionCredentials()),update,begin:(p,journal)=>publishMetaPlacement(productionCredentials(),RELAY_CARD,p,journal),poll:id=>instagramContainerStatus(productionCredentials(),id),finishIg:id=>publishFinishedInstagramContainer(productionCredentials(),id),verifyPresent:(p,id)=>verifyMetaPlacementPresent(productionCredentials(),p,id)});
 return {results,expiry};
}

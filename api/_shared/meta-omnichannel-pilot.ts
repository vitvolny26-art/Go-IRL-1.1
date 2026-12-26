import { createClient } from "@supabase/supabase-js";
import { productionPilotDependencies, PILOT_ACTIVITY_ID, PILOT_EVENT_ID } from "./instagram-city-poster-pilot.js";
import { productionCredentials, verifyMetaBindings, publishMetaPlacement, assertNoMatchingInstagramPost, dueAt, type Placement, type Receipt, type PublishResult } from "./meta-omnichannel-publisher.js";
import { readEnv,requireEnv } from "./env.js";
export const metaPilotPlacements = ["facebook_feed","instagram_feed","facebook_story","instagram_story"] as const;
export type MetaPilotCard = {eventId:string;imageUrl:string;caption:string;expiresAt:string;storyUrl?:string;fingerprint:string};
export type MetaPilotRow = {placement:Placement;status:string;provider_id:string|null;upload_id:string|null;expires_at:string};
export type MetaPilotDeps = {loadCard:()=>Promise<MetaPilotCard>;preflight:()=>Promise<unknown>;reconcileInstagram:()=>Promise<void>;list:()=>Promise<MetaPilotRow[]>;claim:(p:Placement,c:MetaPilotCard)=>Promise<boolean>;upload:(p:Placement,id:string)=>Promise<void>;publish:(card:MetaPilotCard,p:Placement,journal:(id:string)=>Promise<void>)=>Promise<PublishResult>;finish:(p:Placement,receipt:Receipt,expiry:string)=>Promise<void>;review:(p:Placement)=>Promise<void>};
export async function makeMetaPilotCard(card:Omit<MetaPilotCard,"fingerprint">) {
 const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([card.eventId,card.imageUrl,card.caption,card.expiresAt,card.storyUrl??null,metaPilotPlacements])));
 return {...card,fingerprint:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")};
}
export async function runMetaPilot(expected:string,deps:MetaPilotDeps,onlyStories=false,now=Date.now()) {
 const card=await deps.loadCard(); if (card.fingerprint!==expected) return {status:409,body:{error:"meta_pilot_preview_changed"}};
 if (Date.parse(card.expiresAt)<=now) return {status:409,body:{error:"meta_pilot_expired"}};
 await deps.preflight();
 const prior=await deps.list(); const outcomes:Record<string,string>={};
 const feeds=metaPilotPlacements.slice(0,2); const stories=metaPilotPlacements.slice(2);
 const targets=onlyStories?stories:feeds;
 if (onlyStories && !feeds.every(p=>prior.some(r=>r.placement===p&&r.status==="published"))) return {status:409,body:{error:"meta_pilot_feeds_not_verified"}};
 for (const placement of targets) {
  const existing=prior.find(r=>r.placement===placement);
  if (existing) { outcomes[placement]=existing.status; if (existing.status!=="published") break; continue; }
  if (placement.endsWith("story") && (!card.storyUrl||Date.parse(card.expiresAt)-now<86400000)) { outcomes[placement]="story_asset_or_window_unavailable"; continue; }
  if (placement==="instagram_feed") {try {await deps.reconcileInstagram();}catch {outcomes[placement]="reconcile_required";break;}}
  if (!await deps.claim(placement,card)) {outcomes[placement]="already_claimed";break;}
  try {const result=await deps.publish(card,placement,id=>deps.upload(placement,id));if("pending" in result){outcomes[placement]="uploaded";break;}await deps.finish(placement,result,dueAt(placement,new Date(now).toISOString(),card.expiresAt));outcomes[placement]="published";}
  catch {await deps.review(placement).catch(()=>undefined);outcomes[placement]="needs_review";break;}
 }
 return {status:Object.values(outcomes).every(x=>x==="published")?200:Object.values(outcomes).includes("uploaded")?202:409,body:{outcomes}};
}
export function productionMetaPilotDeps(eventId:string):MetaPilotDeps {
 if (readEnv("VERCEL_ENV")!=="production"||![PILOT_ACTIVITY_ID,PILOT_EVENT_ID].includes(eventId)) throw new Error("meta_pilot_not_enabled");
 const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
 const ledger=()=>db.from("int009_meta_pilot_placements");
 const old=productionPilotDependencies(eventId);
 const loadCard=async()=>{
  const card=await old.loadCard(); let storyUrl:string|undefined;
  if(eventId===PILOT_EVENT_ID){const {data,error}=await db.from("city_posters_events").select("metadata").eq("id",eventId).maybeSingle();if(error)throw new Error("meta_pilot_story_lookup_failed");const portrait=data?.metadata?.hero_portrait_url;if(typeof portrait==="string"){const parsed=new URL(portrait);if(parsed.origin===new URL(requireEnv("SUPABASE_URL")).origin&&parsed.pathname.startsWith("/storage/v1/object/public/city-posters-media/")&&/9x16\.jpg$/.test(parsed.pathname))storyUrl=parsed.href;}}
  return makeMetaPilotCard({eventId,imageUrl:card.imageUrl,caption:card.caption,expiresAt:card.expiresAt,storyUrl});
 };
 return {loadCard,preflight:()=>verifyMetaBindings(productionCredentials()),
  reconcileInstagram:async()=>{
   const {data,error}=await db.from("int009_instagram_pilot_publications").select("status,media_id,container_id").eq("event_id",eventId).maybeSingle();if(error)throw new Error("meta_pilot_legacy_unavailable");
   if(data && (data.status!=="needs_review" || data.media_id || data.container_id))throw new Error("meta_pilot_legacy_reconcile_required");
   // Reconcile before sending the new exact feed, also protecting against
   // an automatically crossposted copy from the Facebook Page.
   await assertNoMatchingInstagramPost(productionCredentials(),(await loadCard()).caption);
  },
  list:async()=>{const {data,error}=await ledger().select("placement,status,provider_id,upload_id,expires_at").eq("event_id",eventId);if(error)throw new Error("meta_pilot_ledger_unavailable");return data as MetaPilotRow[];},
  claim:async(p,card)=>{const {error}=await ledger().insert({event_id:eventId,placement:p,fingerprint:card.fingerprint,expires_at:card.expiresAt,status:"claimed"});if(error?.code==="23505")return false;if(error)throw new Error("meta_pilot_claim_failed");return true;},
  upload:async(p,id)=>{const {data,error}=await ledger().update({upload_id:id,status:"uploaded"}).eq("event_id",eventId).eq("placement",p).eq("status","claimed").select("event_id").maybeSingle();if(error||!data)throw new Error("meta_pilot_upload_receipt_failed");},
  publish:(card,p,journal)=>publishMetaPlacement(productionCredentials(),card,p,journal),
  finish:async(p,r,expiry)=>{const {data,error}=await ledger().update({provider_id:r.providerId,upload_id:r.uploadId,status:"published",published_at:new Date().toISOString(),expires_at:expiry}).eq("event_id",eventId).eq("placement",p).in("status",["claimed","uploaded"]).select("event_id").maybeSingle();if(error||!data)throw new Error("meta_pilot_final_receipt_failed");},
  review:async p=>{await ledger().update({status:"needs_review"}).eq("event_id",eventId).eq("placement",p).in("status",["claimed","uploaded"]);},
 };
}

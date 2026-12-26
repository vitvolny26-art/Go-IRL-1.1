import { createClient } from "@supabase/supabase-js";
import { readEnv,requireEnv } from "./env.js";
import { productionMetaPilotDeps, type MetaPilotCard } from "./meta-omnichannel-pilot.js";
import { productionCredentials,verifyMetaBindings,instagramContainerStatus,publishFinishedInstagramContainer,dueAt,type Receipt } from "./meta-omnichannel-publisher.js";
type InstagramPlacement = "instagram_feed"|"instagram_story";
export type PendingRow={event_id:string;placement:InstagramPlacement;status:string;fingerprint:string;upload_id:string;provider_id:null;expires_at:string;created_at:string};
type Outcome="pending"|"published"|"review"|"skipped";
export type PendingDeps={
 card:(row:PendingRow)=>Promise<MetaPilotCard>;
 preflight:()=>Promise<unknown>;
 status:(id:string)=>Promise<unknown>;
 claim:(row:PendingRow)=>Promise<boolean>;
 reviewUploaded:(row:PendingRow)=>Promise<void>;
 reviewClaimed:(row:PendingRow)=>Promise<void>;
 publish:(id:string)=>Promise<Receipt>;
 finish:(row:PendingRow,receipt:Receipt,expiry:string,publishedAt:string)=>Promise<void>;
};
// Approved exact container only. A lost publish response is ambiguous: never retry POST blindly.
export async function resumeInstagram(row:PendingRow,d:PendingDeps,now=Date.now()):Promise<Outcome>{
 if(row.status!=="uploaded"||!/^\d{5,30}$/.test(row.upload_id)||row.provider_id!==null||!["instagram_feed","instagram_story"].includes(row.placement))return "skipped";
 const expires=Date.parse(row.expires_at),created=Date.parse(row.created_at),started=Date.now();
 const tooLate=()=>!Number.isFinite(expires)||!Number.isFinite(created)||now+Date.now()-started-created>3600000||expires<=now+Date.now()-started||(row.placement==="instagram_story"&&expires-(now+Date.now()-started)<86400000);
 if(tooLate()){await d.reviewUploaded(row);return "review";}
 let card:MetaPilotCard;
 try{card=await d.card(row);}catch{return "pending";}
 if(card.fingerprint!==row.fingerprint||Date.parse(card.expiresAt)!==expires){await d.reviewUploaded(row);return "review";}
 let status:unknown;
 try{await d.preflight();status=await d.status(row.upload_id);}catch{return "pending";}
 if(status==="IN_PROGRESS")return "pending";
 if(status!=="FINISHED"||tooLate()){await d.reviewUploaded(row);return "review";}
 if(!await d.claim(row))return "skipped";
 try {
  if(tooLate())throw new Error("meta_pending_expired");
  const receipt=await d.publish(row.upload_id);
  if(receipt.uploadId!==row.upload_id)throw new Error("meta_pending_container_mismatch");
  const publishedAt=new Date(now+Date.now()-started).toISOString();
  await d.finish(row,receipt,dueAt(row.placement,publishedAt,row.expires_at),publishedAt);
  return "published";
 }catch{await d.reviewClaimed(row);return "review";}
}
export async function runProductionMetaPending(){
 if(readEnv("VERCEL_ENV")!=="production"||readEnv("META_PILOT_EXPIRY_ENABLED")!=="true")return {disabled:true};
 const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
 const table=()=>db.from("int009_meta_pilot_placements");
 const {data,error}=await table().select("event_id,placement,status,fingerprint,upload_id,provider_id,expires_at,created_at").eq("status","uploaded").in("placement",["instagram_feed","instagram_story"]).not("upload_id","is",null).is("provider_id",null).order("created_at").limit(2);
 if(error)throw new Error("meta_pending_ledger_unavailable");
 const receiptUpdate=async(row:PendingRow,expected:string,patch:Record<string,unknown>)=>{
  const {data,error}=await table().update(patch).eq("event_id",row.event_id).eq("placement",row.placement).eq("status",expected).eq("fingerprint",row.fingerprint).eq("upload_id",row.upload_id).eq("expires_at",row.expires_at).is("provider_id",null).select("event_id").maybeSingle();
  if(error)throw new Error("meta_pending_ledger_update_failed");return !!data;
 };
 const summary={pending:0,published:0,review:0,skipped:0};
 for(const row of (data??[]) as PendingRow[]){
  const outcome=await resumeInstagram(row,{
   card:r=>productionMetaPilotDeps(r.event_id).loadCard(),
   preflight:()=>verifyMetaBindings(productionCredentials()),
   status:id=>instagramContainerStatus(productionCredentials(),id),
   claim:r=>receiptUpdate(r,"uploaded",{status:"claimed"}),
   reviewUploaded:async r=>{await receiptUpdate(r,"uploaded",{status:"needs_review"});},
   reviewClaimed:async r=>{await receiptUpdate(r,"claimed",{status:"needs_review"});},
   publish:id=>publishFinishedInstagramContainer(productionCredentials(),id),
   finish:async(r,receipt,expiry,publishedAt)=>{if(!await receiptUpdate(r,"claimed",{status:"published",provider_id:receipt.providerId,published_at:publishedAt,expires_at:expiry}))throw new Error("meta_pending_receipt_failed");}
  });
  summary[outcome]++;
 }
 return summary;
}

import { createClient } from "@supabase/supabase-js";
import { readEnv,requireEnv } from "./env.js";
import { productionCredentials,removeMetaFeed,verifyPlacementAbsent,type Placement } from "./meta-omnichannel-publisher.js";
export type ExpiryRow={event_id:string;placement:Placement;status:string;provider_id:string;expires_at:string;published_at:string};
export type ExpiryDeps={list:(now:string)=>Promise<ExpiryRow[]>;claim:(row:ExpiryRow)=>Promise<boolean>;remove:(row:ExpiryRow)=>Promise<unknown>;verifyAbsent:(row:ExpiryRow)=>Promise<unknown>;finish:(row:ExpiryRow,status:"removed"|"expired_verified"|"needs_review")=>Promise<void>};
export async function runMetaExpiry(deps:ExpiryDeps,now=Date.now()){
 const rows=await deps.list(new Date(now).toISOString());const summary={removed:0,expired:0,review:0};
 for(const row of rows){
  if(row.status!=="published"||!row.provider_id||!Number.isFinite(Date.parse(row.expires_at))||Date.parse(row.expires_at)>now)continue;
  if(!await deps.claim(row))continue;
  try{
   if(row.placement==="facebook_feed"||row.placement==="instagram_feed"){
    await deps.remove(row);await deps.verifyAbsent(row);await deps.finish(row,"removed");summary.removed++;
   }else{
    await deps.verifyAbsent(row);await deps.finish(row,"expired_verified");summary.expired++;
   }
  }catch{await deps.finish(row,"needs_review");summary.review++;}
 }
 return summary;
}
export async function runProductionMetaExpiry(){
 if(readEnv("VERCEL_ENV")!=="production"||readEnv("META_PILOT_EXPIRY_ENABLED")!=="true")return {disabled:true};
 const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});const table=()=>db.from("int009_meta_pilot_placements");
 return runMetaExpiry({
  list:async now=>{const {data,error}=await table().select("event_id,placement,status,provider_id,expires_at,published_at").eq("status","published").lte("expires_at",now).order("expires_at").limit(4);if(error)throw new Error("meta_expiry_ledger_unavailable");return data as ExpiryRow[];},
  claim:async row=>{const {data,error}=await table().update({status:"removing"}).eq("event_id",row.event_id).eq("placement",row.placement).eq("status","published").eq("provider_id",row.provider_id).eq("expires_at",row.expires_at).select("event_id").maybeSingle();if(error)throw new Error("meta_expiry_claim_failed");return !!data;},
  remove:row=>{if(row.placement!=="facebook_feed"&&row.placement!=="instagram_feed")throw new Error("meta_expiry_unsupported");return removeMetaFeed(productionCredentials(),row.placement,{providerId:row.provider_id},row.expires_at);},
  verifyAbsent:row=>verifyPlacementAbsent(productionCredentials(),row.placement,row.provider_id),
  finish:async(row,status)=>{const {data,error}=await table().update({status,...(status==="needs_review"?{}:{removed_at:new Date().toISOString()})}).eq("event_id",row.event_id).eq("placement",row.placement).eq("status","removing").eq("provider_id",row.provider_id).select("event_id").maybeSingle();if(error||!data)throw new Error("meta_expiry_receipt_failed");}
 });
}

import type {SupabaseClient} from "@supabase/supabase-js";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const review=/^s0review-[0-9]{1,20}$/;
const revision=/^social-003-[a-z0-9-]{8,48}$/;
const allowed=new Set(["activity","event","offer","afisha","movie"]);
type Request={action:"claim";eventId:string;revision:string;reviewKey:string;parentReviewKey:string|null;kind:string}|{action:"release";eventId:string;revision:string;reviewKey:string;cleanupDone:boolean};
export function parseLegacySharedSlot(value:unknown):Request|null {
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const x=value as Record<string,unknown>,{action,eventId,reviewKey}=x,r=x.revision;
 if(typeof eventId!=="string"||!uuid.test(eventId)||typeof r!=="string"||!revision.test(r)||r.startsWith("social-003-prepared-")||typeof reviewKey!=="string"||!review.test(reviewKey))return null;
 if(action==="claim"&&Object.keys(x).sort().join(",")==="action,eventId,kind,parentReviewKey,reviewKey,revision"&&typeof x.kind==="string"&&allowed.has(x.kind)&&(x.parentReviewKey===null||typeof x.parentReviewKey==="string"&&review.test(x.parentReviewKey)&&x.parentReviewKey!==reviewKey))
  return {action,eventId,revision:r,reviewKey,kind:x.kind,parentReviewKey:x.parentReviewKey as string|null};
 if(action==="release"&&Object.keys(x).sort().join(",")==="action,cleanupDone,eventId,reviewKey,revision"&&typeof x.cleanupDone==="boolean")
  return {action,eventId,revision:r,reviewKey,cleanupDone:x.cleanupDone};
 return null;
}
export async function assertSharedGateInstalled(db:SupabaseClient){
 const r=await db.from("int009_social018_legacy_slot").select("singleton").eq("singleton",true).single();
 if(r.error||!r.data||r.data.singleton!==true)throw Error("shared_gate_unavailable");
}
export async function productionLegacySharedSlot(db:SupabaseClient,input:unknown){
 const x=parseLegacySharedSlot(input);if(!x)throw Error("shared_slot_scope");
 const base={eventId:x.eventId,revision:x.revision,reviewKey:x.reviewKey};
 if(x.action==="release"&&!x.cleanupDone)return {...base,released:false};
 const args={p_event:x.eventId,p_revision:x.revision,p_key:x.reviewKey};
 const r=x.action==="claim"?await db.rpc("int009_social018_claim_legacy",{...args,p_parent:x.parentReviewKey}):await db.rpc("int009_social018_release_legacy",args);
 if(r.error)throw Error("shared_slot_unavailable");
 return x.action==="claim"?{...base,claimed:r.data===true}:{...base,released:r.data===true};
}

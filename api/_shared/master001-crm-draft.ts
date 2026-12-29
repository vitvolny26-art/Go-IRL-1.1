import {createHash,randomBytes} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {requireEnv} from "./env.js";
import type {AuthorizedAdmin} from "./admin-authorization.js";
import {fetchMaster001CrmReview} from "./master001-crm-review.js";
import {isMaster001CrmRequestId} from "../../src/admin/master001CrmReviewContract.js";
import {buildMaster001CrmDraft,canonicalMaster001Draft,master001CrmDraftHashPattern,master001CrmDraftActions} from "../../src/admin/master001CrmDraftContract.js";

type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const prodRpc:Rpc=(name,args)=>createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}}).rpc(name,args);
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","Vary":"Authorization"}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type Result={status:string;request_id?:string;source_hash?:string;profile_id?:string;transfer_id?:string;expires_at?:string};
const first=(data:unknown):Result|undefined=>Array.isArray(data)&&data.length===1&&typeof data[0]?.status==="string"?data[0]:undefined;
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");

export async function handleMaster001CrmDraft(body:Record<string,unknown>,admin:AuthorizedAdmin,authorization:string,rpc:Rpc=prodRpc,load=fetchMaster001CrmReview) {
  if(admin.role!=="superadmin"||!/^Bearer [^\s]+$/.test(authorization))return json(403,{error:"access_denied"});
  const action=body.action,requestId=body.requestId,expectedHash=body.expectedHash;
  if(!isMaster001CrmRequestId(requestId)||!master001CrmDraftActions.includes(action as typeof master001CrmDraftActions[number]))return json(400,{error:"invalid_request"});
  const base={p_request_id:requestId,p_superadmin_user_key:admin.userKey};
  try {
    if(action==="master001_crm_draft_status"){
      if(Object.keys(body).length!==2)return json(400,{error:"invalid_request"});
      const result=await rpc("go_irl_admin_master001_crm_draft_status",base);
      const row=first(result.data);return result.error||!row?json(503,{error:"draft_unavailable"}):json(200,{result:row});
    }
    const provision=action==="master001_crm_provision_draft";
    if(body.confirmed!==true||typeof expectedHash!=="string"||!master001CrmDraftHashPattern.test(expectedHash)||
       Object.keys(body).length!==(provision?5:4)||provision&&(typeof body.candidateId!=="string"||!uuid.test(body.candidateId)))return json(400,{error:"confirmation_required"});
    let candidateEmail:string|undefined,candidateProof:string|undefined,candidateRevision:string|undefined;
    if(provision){
      // Candidate identity comes only from the server-verified existing Google identity, not from caller input.
      const candidate=await rpc("go_irl_admin_master001_crm_candidate",{p_candidate_id:body.candidateId,p_superadmin_user_key:admin.userKey});
      if(candidate.error||!Array.isArray(candidate.data)||candidate.data.length!==1)return json(409,{error:"candidate_unavailable"});
      const c=candidate.data[0] as {email?:unknown;identity_id?:unknown;identity_revision?:unknown};
      if(typeof c.email!=="string"||!/^\S+@\S+\.\S+$/.test(c.email)||typeof c.identity_id!=="string"||!uuid.test(c.identity_id)||typeof c.identity_revision!=="string"||!Number.isFinite(Date.parse(c.identity_revision)))return json(409,{error:"candidate_unavailable"});
      candidateEmail=c.email;candidateProof=c.identity_id;candidateRevision=c.identity_revision;
    }
    const loaded=await load(requestId,authorization,fetch,candidateEmail);
    if(provision&&loaded.candidateMatch!==true)return json(409,{error:"candidate_email_mismatch"});
    const draft=buildMaster001CrmDraft(loaded.review);
    const hash=sha(canonicalMaster001Draft(draft));
    if(hash!==expectedHash)return json(409,{error:"source_changed"});
    if(!provision){
      const write=await rpc("go_irl_admin_master001_crm_prepare",{...base,p_zoho_lead_id:draft.zohoLeadId,p_source_hash:hash,p_requested_mode:draft.requestedBookingMode});
      const row=first(write.data);if(write.error||!row)return json(503,{error:"draft_unavailable"});
      return json(["prepared","provisioned","already_provisioned"].includes(row.status)?200:409,{result:row});
    }
    const rawToken=randomBytes(32).toString("base64url");
    const result=await rpc("go_irl_admin_master001_crm_provision",{...base,p_zoho_lead_id:draft.zohoLeadId,p_source_hash:hash,p_candidate_id:body.candidateId,p_google_identity_id:candidateProof,p_google_revision:candidateRevision,p_token_hash:sha(rawToken),p_draft:draft});
    const row=first(result.data);if(result.error||!row)return json(503,{error:"draft_unavailable"});
    if(row.status==="provisioned"&&row.profile_id&&row.transfer_id&&row.expires_at)return json(200,{result:row,claimUrl:"https://go-irl.fun/beauty/claim?owner_transfer="+encodeURIComponent(rawToken)});
    // Idempotent retry preserves the prior profile and never issues a new bearer link automatically.
    if(row.status==="already_provisioned")return json(200,{result:row});
    return json(409,{result:row});
  }catch(error){
    const code=error instanceof Error?error.message:"";
    return ["unsupported_city","unsupported_profession","profile_requires_review"].includes(code)?json(409,{error:code}):json(503,{error:"draft_unavailable"});
  }
}

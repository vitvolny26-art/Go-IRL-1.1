import { isMaster001CrmReceipt, isMaster001CrmRequestId, isMaster001CrmReview, type Master001CrmReview } from "../../src/admin/master001CrmReviewContract.js";
import { normalizeMasterProfile } from "./master-intake-canonical.cjs";

const endpoint="https://n8n.go-irl.fun/webhook/grooming018-beauty-master-requests";
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{
  "Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store","Vary":"Authorization","X-Content-Type-Options":"nosniff",
}});
export const master001CrmActions = new Set(["master001_crm_list","master001_crm_read"]);
// Private server-only match. The applicant's email is never returned to the browser.
export async function fetchMaster001CrmReview(requestId:string,authorization:string,fetcher:typeof fetch=fetch,candidateEmail?:string):Promise<{review:Master001CrmReview;candidateMatch?:boolean}>{
  if(!isMaster001CrmRequestId(requestId)||!/^Bearer [^\s]+$/.test(authorization))throw Error("crm_review_unavailable");
  const response=await fetcher(endpoint,{method:"POST",redirect:"error",headers:{authorization,"Content-Type":"application/json",accept:"application/json"},body:JSON.stringify({mode:"owner_crm_read",requestId,...(candidateEmail?{candidateEmail}:{})}),signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error("crm_review_unavailable");
  const payload=await response.json() as {contract?:unknown;review?:unknown;candidateMatch?:unknown};
  if(payload.contract!=="master001-crm-review-v1"||!isMaster001CrmReview(payload.review)||payload.review.requestId!==requestId)throw Error("crm_review_unavailable");
  const review=payload.review;
  const normalized=normalizeMasterProfile({profile_details:review.profile,services:review.services,
      availability:review.availability,booking_mode:review.bookingMode,public_email:true});
  if(!normalized||candidateEmail&&typeof payload.candidateMatch!=="boolean")throw Error("crm_review_unavailable");
  return {review,...(candidateEmail?{candidateMatch:payload.candidateMatch===true}:{})};
}

export async function handleMaster001CrmReview(
  body:Record<string,unknown>, role:string, authorization:string, fetcher:typeof fetch=fetch,
):Promise<Response>{
  if(role!=="superadmin"||!/^Bearer [^\s]+$/.test(authorization))return json(403,{error:"access_denied"});
  const isList=body.action==="master001_crm_list";
  const requestId=body.requestId;
  if(isList?Object.keys(body).length!==1:
    body.action!=="master001_crm_read"||Object.keys(body).length!==2||!isMaster001CrmRequestId(requestId))
    return json(400,{error:"invalid_request"});
  try {
    const response=await fetcher(endpoint,{method:"POST",redirect:"error",headers:{authorization,"Content-Type":"application/json",accept:"application/json"},body:JSON.stringify(isList?{mode:"owner_crm_list"}:{mode:"owner_crm_read",requestId}),signal:AbortSignal.timeout(20000)});
    if(!response.ok)return json(response.status===404?404:503,{error:response.status===404?"crm_review_not_found":"crm_review_unavailable"});
    const payload=await response.json() as {contract?:unknown;requests?:unknown;review?:unknown};
    if(payload.contract!=="master001-crm-review-v1")return json(503,{error:"crm_review_unavailable"});
    if(isList){
      if(!Array.isArray(payload.requests)||payload.requests.length>100||!payload.requests.every(isMaster001CrmReceipt)||
          new Set(payload.requests.map(r=>r.requestId)).size!==payload.requests.length)return json(503,{error:"crm_review_unavailable"});
      return json(200,{requests:payload.requests});
    }
    const review=payload.review;
    if(!isMaster001CrmReview(review)||review.requestId!==requestId)return json(503,{error:"crm_review_unavailable"});
    // Validate the profile again at the existing API boundary; contact fields are deliberately absent.
    const normalized=normalizeMasterProfile({profile_details:review.profile,services:review.services,
      availability:review.availability,booking_mode:review.bookingMode,public_email:true});
    if(!normalized)return json(503,{error:"crm_review_unavailable"});
    return json(200,{review});
  }catch{return json(503,{error:"crm_review_unavailable"});}
}

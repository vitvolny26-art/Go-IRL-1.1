import { getTrustedAccessToken } from "../authSession";
import { isMaster001CrmReceipt,isMaster001CrmReview,isMaster001CrmRequestId, type Master001CrmReceipt,type Master001CrmReview } from "./master001CrmReviewContract";
type Dependencies={getToken?:()=>Promise<string|null>;fetcher?:typeof fetch;signal?:AbortSignal};
async function request(action:string,requestId:string|undefined,deps:Dependencies){
  const token=await (deps.getToken||getTrustedAccessToken)();
  if(!token)throw Error("trusted_session_required");
  const response=await (deps.fetcher||fetch)("/api/admin/session",{
    method:"POST",cache:"no-store",headers:{"Content-Type":"application/json",authorization:"Bearer "+token},
    body:JSON.stringify(requestId?{action,requestId}:{action}),signal:deps.signal,
  });
  const result=await response.json();
  if(!response.ok)throw Error("crm_review_unavailable");
  return result;
}
export async function listMaster001CrmReviews(deps:Dependencies={}):Promise<Master001CrmReceipt[]>{
  const {requests}=await request("master001_crm_list",undefined,deps);
  if(!Array.isArray(requests)||requests.length>100||!requests.every(isMaster001CrmReceipt))throw Error("crm_review_unavailable");
  return requests;
}
export async function readMaster001CrmReview(requestId:string,deps:Dependencies={}):Promise<Master001CrmReview>{
  if(!isMaster001CrmRequestId(requestId))throw Error("invalid_request");
  const {review}=await request("master001_crm_read",requestId,deps);
  if(!isMaster001CrmReview(review)||review.requestId!==requestId)throw Error("crm_review_unavailable");
  return review;
}

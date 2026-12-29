import {describe,it,expect,vi} from "vitest";
import {handleMaster001CrmDraft} from "../../../api/_shared/master001-crm-draft";
import {fetchMaster001CrmReview} from "../../../api/_shared/master001-crm-review";
import {buildMaster001CrmDraft,master001CrmDraftHash} from "../../../src/admin/master001CrmDraftContract";
import type {Master001CrmReview} from "../../../src/admin/master001CrmReviewContract";
import {createHash} from "node:crypto";

const requestId="GOIRL-838D2819-27BF-4AFA-A8C6-83DC8B0F7F4A";
const candidateId="11111111-1111-4111-8111-111111111111";
const identityId="22222222-2222-4222-8222-222222222222";
const profileId="33333333-3333-4333-8333-333333333333";
const transferId="44444444-4444-4444-8444-444444444444";
const actor={ok:true,userKey:"admin",subject:"test",role:"superadmin"} as const;
const review:Master001CrmReview={requestId,checkedAt:"2026-12-29T14:15:00Z",status:"verified",zohoLeadId:"1064249000000731002",profession:"hairdresser",otherProfession:"",city:"Olomouc",language:"ru",policyVersion:"1.4",profile:{display_name:"QA M07 fixture",public_location:"Olomouc, centrum",exact_address:"Private exact address",about:"Контрольная заявка мастера",spoken_languages:"cs, ru",experience:"",specialization_detail:"",hygiene:"",materials:"",certificates:"",booking_notes:"",portrait_url:"https://private.example.test/portrait",portfolio_urls:["https://private.example.test/work"]},services:[{name:"QA стрижка",price_czk:500,price_kind:"from",duration_minutes:45,buffer_minutes:0}],availability:{weekdays:["mon","tue","wed","thu","fri"],start_time:"09:00",end_time:"17:00",break_start:"",break_end:""},bookingMode:"semi_automatic"};
const draft=buildMaster001CrmDraft(review);
const hash=createHash("sha256").update(JSON.stringify(draft)).digest("hex");
const candidate={identity_id:identityId,identity_revision:"2026-12-29T00:00:00.123456Z",email:"fixture@example.test"};
const req={action:"master001_crm_prepare_draft",requestId,expectedHash:hash,confirmed:true};
const prov={action:"master001_crm_provision_draft",requestId,expectedHash:hash,confirmed:true,candidateId};
const load=vi.fn(async()=>({review,candidateMatch:true}));
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
describe("M07 source and server boundary",()=>{
 it("draft projection excludes precise address, images and contact details; preserves price type and source locale",async()=>{
   expect(JSON.stringify(draft)).not.toContain("Private exact address");expect(JSON.stringify(draft)).not.toContain("private.example.test");
   expect(draft.services[0]).toEqual(review.services[0]);expect(draft.language).toBe("ru");expect(await master001CrmDraftHash(draft)).toBe(hash);
 });
 it("unsupported city/profession never silently maps to another category",()=>{
   expect(()=>buildMaster001CrmDraft({...review,city:"Brno"})).toThrow("unsupported_city");
   expect(()=>buildMaster001CrmDraft({...review,profession:"other"})).toThrow("unsupported_profession");
 });
 it("non-superadmin denied before provider or RPC calls",async()=>{
   const rpc=vi.fn(),source=vi.fn();expect((await handleMaster001CrmDraft(req,{...actor,role:"admin"},"Bearer t",rpc,source)).status).toBe(403);
   expect(rpc).not.toHaveBeenCalled();expect(source).not.toHaveBeenCalled();
 });
 it("confirmation and request hash required, no client email or payload accepted",async()=>{
   const rpc=vi.fn(),source=vi.fn();
   for(const body of [{...req,confirmed:false},{...req,expectedHash:"bad"},{...prov,email:"fake@example.test"},{...prov,candidateId:"bad"}])expect((await handleMaster001CrmDraft(body,actor,"Bearer t",rpc,source)).status).toBe(400);
   expect(rpc).not.toHaveBeenCalled();expect(source).not.toHaveBeenCalled();
 });
 it("prepare re-fetches source; metadata only is persisted",async()=>{
   const rpc=vi.fn(async()=>({data:[{status:"prepared",request_id:requestId,source_hash:hash}],error:null}));
   expect((await handleMaster001CrmDraft(req,actor,"Bearer t",rpc,load)).status).toBe(200);
   expect(rpc).toHaveBeenCalledWith("go_irl_admin_master001_crm_prepare",{p_request_id:requestId,p_superadmin_user_key:"admin",p_zoho_lead_id:review.zohoLeadId,p_source_hash:hash,p_requested_mode:"semi_automatic"});
 });
 it("changed profile requires fresh review; no prepare RPC write",async()=>{
   const rpc=vi.fn(),source=vi.fn(async()=>({review:{...review,services:[{...review.services[0],price_czk:600}]}}));
   const response=await handleMaster001CrmDraft(req,actor,"Bearer t",rpc,source);
   expect(response.status).toBe(409);expect(await response.json()).toEqual({error:"source_changed"});expect(rpc).not.toHaveBeenCalled();
 });
 it("provision does not trust client identity and fails if match proof is false",async()=>{
   const rpc=vi.fn(async()=>({data:[candidate],error:null}));const source=vi.fn(async()=>({review,candidateMatch:false}));
   const res=await handleMaster001CrmDraft(prov,actor,"Bearer t",rpc,source);
   expect(res.status).toBe(409);expect(await res.json()).toEqual({error:"candidate_email_mismatch"});
   expect(source).toHaveBeenCalledWith(requestId,"Bearer t",fetch,candidate.email);expect(rpc).toHaveBeenCalledTimes(1);
 });
 it("provisions exact matched account with hash-only token, no applicant email or address in payload",async()=>{
   const rpc=vi.fn(async(name:string)=>name==="go_irl_admin_master001_crm_candidate"?{data:[candidate],error:null}:{data:[{status:"provisioned",request_id:requestId,profile_id:profileId,transfer_id:transferId,expires_at:"2026-12-31T12:00:00Z"}],error:null});
   const res=await handleMaster001CrmDraft(prov,actor,"Bearer t",rpc,load);expect(res.status).toBe(200);
   const payload=await res.json();const token=new URL(payload.claimUrl).searchParams.get("owner_transfer");
   const args=(rpc.mock.calls as unknown as [string,Record<string,unknown>][])[1][1];
   expect(args.p_google_identity_id).toBe(identityId);expect(args.p_google_revision).toBe(candidate.identity_revision);
   expect(args.p_token_hash).toBe(createHash("sha256").update(token!).digest("hex"));
   expect(JSON.stringify(args)).not.toContain(candidate.email);expect(JSON.stringify(args)).not.toContain("Private exact address");expect(JSON.stringify(args)).not.toContain("private.example.test");
   expect(args.p_draft).toEqual(draft);
 });
 it("idempotent response never yields replacement token or new link",async()=>{
   const rpc=vi.fn(async(name:string)=>name==="go_irl_admin_master001_crm_candidate"?{data:[candidate],error:null}:{data:[{status:"already_provisioned",request_id:requestId,profile_id:profileId}],error:null});
   const res=await handleMaster001CrmDraft(prov,actor,"Bearer t",rpc,load);expect(res.status).toBe(200);expect(await res.json()).not.toHaveProperty("claimUrl");
 });
 it("uses only server-side n8n candidate proof, old workflow fail closed",async()=>{
   const good=vi.fn(async()=>reply({contract:"master001-crm-review-v1",review,candidateMatch:true}));
   expect(await fetchMaster001CrmReview(requestId,"Bearer t",good,candidate.email)).toEqual({review,candidateMatch:true});
   expect(good).toHaveBeenCalledWith(expect.stringContaining("grooming018"),expect.objectContaining({body:JSON.stringify({mode:"owner_crm_read",requestId,candidateEmail:candidate.email})}));
   await expect(fetchMaster001CrmReview(requestId,"Bearer t",vi.fn(async()=>reply({contract:"master001-crm-review-v1",review})),candidate.email)).rejects.toThrow("crm_review_unavailable");
 });
});

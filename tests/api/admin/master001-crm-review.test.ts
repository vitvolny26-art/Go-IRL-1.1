import {describe,it,expect,vi} from "vitest";
import {handleMaster001CrmReview} from "../../../api/_shared/master001-crm-review";
import {isMaster001CrmRequestId} from "../../../src/admin/master001CrmReviewContract";
import {listMaster001CrmReviews,readMaster001CrmReview} from "../../../src/admin/master001CrmReviewClient";
import {masterTelegramPathForStart,masterTelegramStartForPath} from "../../../src/notifications/masterTelegramRoute";

const requestId="GOIRL-838D2819-27BF-4AFA-A8C6-83DC8B0F7F4A";
const receipt={requestId,checkedAt:"2026-12-29T14:15:00Z",status:"verified"};
const contract="master001-crm-review-v1";
const profile={display_name:"QA M05 TEST only",public_location:"QA test area",exact_address:"Тестовый адрес",about:"Контрольная тестовая заявка",spoken_languages:"cs, ru",experience:"",specialization_detail:"",hygiene:"",materials:"",certificates:"",booking_notes:"",portrait_url:"",portfolio_urls:[]};
const review={...receipt,zohoLeadId:"1064249000000731002",profession:"hairdresser",otherProfession:"",city:"Olomouc",language:"ru",policyVersion:"1.4",profile,services:[{name:"QA тестовая стрижка",price_czk:500,price_kind:"fixed",duration_minutes:45,buffer_minutes:0}],availability:{weekdays:["mon","tue","wed","thu","fri"],start_time:"09:00",end_time:"17:00",break_start:"",break_end:""},bookingMode:"semi_automatic"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
describe("M06 existing admin session action",()=>{
  it("denies missing role and non-superadmin before any upstream read",async()=>{
    const fetcher=vi.fn();
    for(const [role,authorization] of [["admin","Bearer token"],["superadmin",""],["master","Bearer token"]]){
      expect((await handleMaster001CrmReview({action:"master001_crm_list"},role,authorization,fetcher)).status).toBe(403);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejects malformed or forged request before contacting Zoho",async()=>{
    const fetcher=vi.fn();
    for(const body of [{action:"master001_crm_read",requestId:"bad"},{action:"master001_crm_read",requestId,zohoLeadId:"attacker"},{action:"master001_crm_list",anything:1}])expect((await handleMaster001CrmReview(body,"superadmin","Bearer t",fetcher)).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("lists only ID and metadata, using existing private webhook",async()=>{
    const fetcher=vi.fn(async()=>reply({contract,requests:[receipt]}));
    const result=await handleMaster001CrmReview({action:"master001_crm_list"},"superadmin","Bearer t",fetcher);
    expect(result.status).toBe(200);expect(await result.json()).toEqual({requests:[receipt]});
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(fetcher).toHaveBeenCalledWith("https://n8n.go-irl.fun/webhook/grooming018-beauty-master-requests",expect.objectContaining({body:JSON.stringify({mode:"owner_crm_list"}),redirect:"error",headers:expect.objectContaining({authorization:"Bearer t"})}));
  });
  it("does not mistake legacy selector for a successful empty CRM list",async()=>{const fetcher=vi.fn(async()=>reply({requests:[]}));expect((await handleMaster001CrmReview({action:"master001_crm_list"},"superadmin","Bearer t",fetcher)).status).toBe(503);});
  it("rejects duplicate or contact-containing list",async()=>{for(const requests of [[receipt,receipt],[{...receipt,email:"private@example.com"}]])expect((await handleMaster001CrmReview({action:"master001_crm_list"},"superadmin","Bearer t",vi.fn(async()=>reply({contract,requests})))).status).toBe(503);});
  it("reads exact profile idempotently; checks downstream result and numeric fields",async()=>{
    const fetcher=vi.fn(async()=>reply({contract,review}));for(let i=0;i<2;i++){const result=await handleMaster001CrmReview({action:"master001_crm_read",requestId},"superadmin","Bearer t",fetcher);expect(result.status).toBe(200);expect(await result.json()).toEqual({review});}
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("fails closed for mismatched identity, extra PII or invalid numeric service",async()=>{
    for(const invalid of [{...review,requestId:"GOIRL-11111111-1111-4111-8111-111111111111"},{...review,phone:"+420000000000"},{...review,services:[{...review.services[0],duration_minutes:0}]}]){
      expect((await handleMaster001CrmReview({action:"master001_crm_read",requestId},"superadmin","Bearer t",vi.fn(async()=>reply({contract,review:invalid})))).status).toBe(503);
    }
  });
  it("client reads exact receipt and details; no token means no request",async()=>{
    const fetcher=vi.fn(async(_url:RequestInfo|URL,init?:RequestInit)=>reply(JSON.parse(String(init?.body)).action==="master001_crm_list"?{requests:[receipt]}:{review}));
    const deps={getToken:async()=>"trusted-token",fetcher};
    expect(await listMaster001CrmReviews(deps)).toEqual([receipt]);
    expect(await readMaster001CrmReview(requestId,deps)).toEqual(review);
    const denied=vi.fn();await expect(listMaster001CrmReviews({getToken:async()=>null,fetcher:denied})).rejects.toThrow("trusted_session_required");expect(denied).not.toHaveBeenCalled();
  });
  it("Telegram exact request navigation with verified initData only",()=>{
    expect(isMaster001CrmRequestId(requestId)).toBe(true);
    expect(masterTelegramStartForPath("/admin?master_intake="+requestId)).toBe("m1-review-"+requestId);
    expect(masterTelegramPathForStart("m1-review-"+requestId,true)).toBe("/admin?master_intake="+requestId);
    expect(masterTelegramPathForStart("m1-review-"+requestId,false)).toBeNull();
    expect(masterTelegramPathForStart("m1-review-"+requestId+"bad",true)).toBeNull();
  });
});

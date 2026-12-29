import {describe,it,expect,vi} from "vitest";
import {handleMasterIntakeGateway} from "./master-intake-gateway";
const ORIGIN="https://go-irl-beauty.webflow.io";
const URL="https://go-irl.fun/api/master-intake";
const id="GOIRL-11111111-2222-4333-8444-555555555555";
const req={request_id:id,profession:"hairdresser",name:"Synthetic Fixture",email:"qa@example.invalid",phone:"+420 000 000 001",city:"Test City",profile_details:{display_name:"Test Master",public_location:"Centrum",exact_address:"QA address",about:"Synthetic professional description",spoken_languages:"cs,ru",experience:"",specialization_detail:"",hygiene:"",materials:"",certificates:"",booking_notes:"",portrait_url:"",portfolio_urls:[]},services:[{name:"Synthetic service",price_czk:500,price_kind:"fixed",duration_minutes:45,buffer_minutes:0}],booking_mode:"semi_automatic",availability:{weekdays:["mon","tue"],start_time:"09:00",end_time:"17:00",break_start:"",break_end:""},contact_channels:{instagram:"qa_test"},public_email:false,language:"cs",consent_recorded:true,policy_version:"TEST",challenge:"synthetic-proof"};
const config={enabled:true,policyVersion:"TEST",challengeSecret:"synthetic-secret",relaySecret:"synthetic-relay-secret-123456789012345",relayUrl:"https://n8n.go-irl.fun/webhook/lead-form-handler-2kfyi4bvcl",edgeRateLimitVerified:true};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
const mock=()=>vi.fn<typeof fetch>().mockResolvedValueOnce(response({success:true,hostname:"go-irl-beauty.webflow.io",action:"master-intake-v2"})).mockResolvedValueOnce(response({request_id:id,status:"accepted",receipt_verified:true}));
const post=(body:unknown=req,org=ORIGIN)=>new Request(URL,{method:"POST",headers:{origin:org,"content-type":"application/json"},body:JSON.stringify(body)});
describe("MASTER001 M03 disabled bridge",()=>{
 it("fails closed by default when config disabled; no network",async()=>{const f=mock();const r=await handleMasterIntakeGateway(post(),{config:{...config,enabled:false},fetcher:f});expect(r.status).toBe(503);expect(f).not.toHaveBeenCalled();});
 it.each([{edgeRateLimitVerified:false},{relayUrl:"https://example.invalid/webhook/lead-form-handler-2kfyi4bvcl"},{relayUrl:"https://n8n.go-irl.fun/webhook/other"},{relaySecret:"short"},{challengeSecret:""}])("invalid config fails closed",async change=>{const f=mock();expect((await handleMasterIntakeGateway(post(),{config:{...config,...change},fetcher:f})).status).toBe(503);expect(f).not.toHaveBeenCalled();});
 it("rejects foreign origin before any network",async()=>{const f=mock();expect((await handleMasterIntakeGateway(post(req,"https://example.invalid"),{config,fetcher:f})).status).toBe(403);expect(f).not.toHaveBeenCalled();});
 it("only allows exact CORS preflight",async()=>{const f=mock();const r=await handleMasterIntakeGateway(new Request(URL,{method:"OPTIONS",headers:{origin:ORIGIN}}),{config,fetcher:f});expect(r.status).toBe(204);expect(r.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);expect(f).not.toHaveBeenCalled();});
 it("rejects invalid method and content type",async()=>{const f=mock();expect((await handleMasterIntakeGateway(new Request(URL,{headers:{origin:ORIGIN}}),{config,fetcher:f})).status).toBe(405);expect((await handleMasterIntakeGateway(new Request(URL,{method:"POST",headers:{origin:ORIGIN,"content-type":"text/plain"},body:"test"}),{config,fetcher:f})).status).toBe(415);expect(f).not.toHaveBeenCalled();});
 it("rejects oversized streaming body before JSON or network",async()=>{const f=mock();expect((await handleMasterIntakeGateway(post({...req,profile_details:{...req.profile_details,about:"x".repeat(20000)}}),{config,fetcher:f})).status).toBe(413);expect(f).not.toHaveBeenCalled();});
 it.each([{consent_recorded:false},{policy_version:"stale"},{request_id:"fake"},{profession:"missing"},{phone:"nope"},{unknown:"pii"}])("rejects invalid application",async change=>{const f=mock();expect((await handleMasterIntakeGateway(post({...req,...change}),{config,fetcher:f})).status).toBe(400);expect(f).not.toHaveBeenCalled();});
 it.each([{success:false,hostname:"go-irl-beauty.webflow.io",action:"master-intake-v2"},{success:true,hostname:"evil.invalid",action:"master-intake-v2"},{success:true,hostname:"go-irl-beauty.webflow.io",action:"other"}])("challenge fail closed; no relay",async proof=>{const f=vi.fn<typeof fetch>().mockResolvedValueOnce(response(proof));expect((await handleMasterIntakeGateway(post(),{config,fetcher:f})).status).toBe(403);expect(f).toHaveBeenCalledTimes(1);});
 it("relays only canonical intake; CAPTCHA gets no applicant data or relay credential",async()=>{const f=mock();const r=await handleMasterIntakeGateway(post(),{config,fetcher:f});expect(r.status).toBe(200);expect(await r.json()).toEqual({request_id:id,status:"accepted"});expect(f).toHaveBeenCalledTimes(2);
 const verifyBody=String(f.mock.calls[0][1]?.body);expect(verifyBody).not.toContain(req.email);expect(verifyBody).not.toContain(config.relaySecret);
 const relay=f.mock.calls[1][1];expect(relay?.headers).toHaveProperty("authorization",`Bearer ${config.relaySecret}`);expect(JSON.parse(String(relay?.body))).toEqual({...req,challenge:undefined,other_profession:""});});
 it.each([{status:"accepted",request_id:id},{status:"accepted",request_id:"wrong",receipt_verified:true},{status:"pending",request_id:id,receipt_verified:true}])("unverified upstream never accepted",async receipt=>{const f=vi.fn<typeof fetch>().mockResolvedValueOnce(response({success:true,hostname:"go-irl-beauty.webflow.io",action:"master-intake-v2"})).mockResolvedValueOnce(response(receipt));expect((await handleMasterIntakeGateway(post(),{config,fetcher:f})).status).toBe(503);});
 it.each([
 {profile_details:{...req.profile_details,about:""}},
 {services:[]},
 {services:[{...req.services[0],price_czk:-1}]},
 {services:[{...req.services[0],duration_minutes:0}]},
 {services:[{...req.services[0],price_kind:"from"}],booking_mode:"automatic"},
 {booking_mode:"automatic",availability:{...req.availability,end_time:"08:00"}},
 {phone:"",public_email:false,contact_channels:{}},
 {contact_channels:{instagram:"https://evil.invalid/qa"}},
 {contact_channels:{telegram:"javascript:alert(1)"}},
 {contact_channels:{secret:"private"}},
 {profile_details:{...req.profile_details,portfolio_urls:["http://example.invalid/photo"]}},
 ])("rejects incomplete or unsafe cabinet draft",async change=>{const f=mock();expect((await handleMasterIntakeGateway(post({...req,...change}),{config,fetcher:f})).status).toBe(400);expect(f).not.toHaveBeenCalled();});
 it("accepts optional phone, verified public channel, and structured portfolio links",async()=>{const f=mock();const r=await handleMasterIntakeGateway(post({...req,phone:"",contact_channels:{telegram:"https://t.me/QAfixture",whatsapp:"+420000000000",instagram:"qa_test"},profile_details:{...req.profile_details,portfolio_urls:["https://example.invalid/work.jpg"]},services:[{...req.services[0],price_kind:"from"}]}),{config,fetcher:f});expect(r.status).toBe(200);const body=JSON.parse(String(f.mock.calls[1][1]?.body));expect(body.phone).toBe("");expect(body.contact_channels.telegram).toBe("https://t.me/QAfixture");expect(body.services[0].price_kind).toBe("from");expect(body.profile_details.portfolio_urls).toEqual(["https://example.invalid/work.jpg"]);});
 it("returns sanitized errors if provider has PII",async()=>{const f=mock();f.mockReset().mockRejectedValueOnce(Error("private@example.invalid"));const r=await handleMasterIntakeGateway(post(),{config,fetcher:f});expect(r.status).toBe(503);expect(await r.text()).not.toContain("private@example.invalid");});
});

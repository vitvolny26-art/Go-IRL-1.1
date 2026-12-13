import {createHmac} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createConsentFlow} from "./oauth-consent-dev.js";
const origin="https://example.invalid",uri=origin+"/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const session=(sub="existing")=>{const h=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),p=Buffer.from(JSON.stringify({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub,go_irl_user_key:sub,exp:Math.floor(Date.now()/1000)+300})).toString("base64url");return "Bearer "+h+"."+p+"."+createHmac("sha256","fixture").update(h+"."+p).digest("base64url");};
const req=(p:Record<string,string>,auth=session(),site=origin)=>new Request(origin,{method:"POST",headers:{authorization:auth,origin:site},body:new URLSearchParams(p)});
const params={response_type:"code",code_challenge_method:"S256",client_id:"client",redirect_uri:uri,code_challenge:c,state:"fixture"};
const flow=()=>createConsentFlow("fixture",async key=>({id:key,user_key:key}),{client:[uri]},origin,async i=>"fixture-"+i.userId);
describe("isolated consent flow",()=>{
 it("binds consent and redeems once",async()=>{const f=flow(),{csrf}=await (await f.begin(req(params))).json();const a=await f.consent(req({csrf,decision:"approve"}));expect(a.status).toBe(200);const {code}=await a.json();expect((await f.consent(req({csrf,decision:"approve"}))).status).toBe(403);const p={grant_type:"authorization_code",code,client_id:"client",redirect_uri:uri,code_verifier:v};const rs=await Promise.all([f.token(req(p)),f.token(req(p))]);expect(rs.map(r=>r.status).sort()).toEqual([200,400]);});
 it("rejects cross-origin",async()=>expect((await flow().begin(req(params,session(),"https://other.invalid"))).status).toBe(403));
 it("rejects cross-account consent",async()=>{const f=flow(),{csrf}=await (await f.begin(req(params))).json();expect((await f.consent(req({csrf,decision:"approve"},session("other")))).status).toBe(403);});
 it("denial consumes consent",async()=>{const f=flow(),{csrf}=await (await f.begin(req(params))).json();const denial=await f.consent(req({csrf,decision:"deny"}));expect(denial.status).toBe(200);expect(await denial.json()).toEqual({oauth_denied:true,redirect_uri:uri,state:"fixture"});expect((await f.consent(req({csrf,decision:"approve"}))).status).toBe(403);});
});

import {describe,it,expect} from "vitest";
import {DevAuthorizationCodes} from "./oauth-code-dev.js";
import {createDevOAuthHandlers} from "./oauth-dev-endpoints.js";
const uri="https://example.invalid/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const req=(p:Record<string,string>)=>new Request("https://example.invalid",{method:"POST",body:new URLSearchParams(p)});
const auth={response_type:"code",code_challenge_method:"S256",client_id:"client",redirect_uri:uri,code_challenge:c,state:"fixture"};
describe("isolated OAuth handler flow",()=>{
 it("requires authenticated existing account",async()=>{const h=createDevOAuthHandlers(new DevAuthorizationCodes({client:[uri]}),async()=>null,async()=>"fixture");expect((await h.authorize(req(auth))).status).toBe(401);});
 it("redeems once and preserves canonical identity",async()=>{const h=createDevOAuthHandlers(new DevAuthorizationCodes({client:[uri]}),async()=>"existing",async i=>i.userId);const a=await h.authorize(req(auth));expect(a.status).toBe(200);const {code,state}=await a.json();expect(state).toBe("fixture");const p={grant_type:"authorization_code",code,client_id:"client",redirect_uri:uri,code_verifier:v};const results=await Promise.all([h.token(req(p)),h.token(req(p))]);expect(results.map(r=>r.status).sort()).toEqual([200,400]);expect((await results.find(r=>r.status===200)!.json()).access_token).toBe("existing");});
 it("rejects plain PKCE",async()=>{const h=createDevOAuthHandlers(new DevAuthorizationCodes({client:[uri]}),async()=>"existing",async()=>"fixture");expect((await h.authorize(req({...auth,code_challenge_method:"plain"}))).status).toBe(400);});
});

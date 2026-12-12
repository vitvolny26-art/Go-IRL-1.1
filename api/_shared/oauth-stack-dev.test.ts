import {createHmac} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createDevOAuthStack} from "./oauth-stack-dev.js";
const origin="https://example.invalid",uri=origin+"/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
describe("isolated OAuth stack E2E",()=>{
 it("verifies session, consent, PKCE, token and MCP guard",async()=>{
 const h=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),p=Buffer.from(JSON.stringify({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:"existing",go_irl_user_key:"existing",exp:Math.floor(Date.now()/1000)+300})).toString("base64url");
 const auth="Bearer "+h+"."+p+"."+createHmac("sha256","fixture").update(h+"."+p).digest("base64url");
 const stack=createDevOAuthStack({sessionSecret:"fixture",tokenKey:Buffer.alloc(32,7),issuer:origin,origin,redirects:{client:[uri]},lookup:async key=>({id:key,user_key:key})},async()=>Response.json({jsonrpc:"2.0",id:1,result:{tools:[]}}));
 const req=(body:Record<string,string>)=>new Request(origin,{method:"POST",headers:{authorization:auth,origin},body:new URLSearchParams(body)});
 const a=await stack.begin(req({response_type:"code",code_challenge_method:"S256",client_id:"client",redirect_uri:uri,code_challenge:c,state:"fixture"}));expect(a.status).toBe(200);
 const {csrf}=await a.json();const b=await stack.consent(req({csrf,decision:"approve"}));expect(b.status).toBe(200);const {code}=await b.json();
 const params={grant_type:"authorization_code",code,client_id:"client",redirect_uri:uri,code_verifier:v};
 const t=await stack.token(req(params));expect(t.status).toBe(200);const {access_token}=await t.json();
 expect((await stack.token(req(params))).status).toBe(400);
 expect((await stack.mcp(new Request(origin+"/mcp"))).status).toBe(401);
 const r=await stack.mcp(new Request(origin+"/mcp",{headers:{authorization:"Bearer "+access_token}}));expect(r.status).toBe(200);expect((await r.json()).result.tools).toEqual([]);
 });
});

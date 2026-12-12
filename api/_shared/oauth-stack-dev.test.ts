import {createRequire} from "node:module";
import {afterAll} from "vitest";
import {createDevPgQuery,type DevPgPool} from "./oauth-pg-driver-dev.js";
import {createHmac} from "node:crypto";
import {describe,it,expect} from "vitest";
import {mcpHandler} from "./go-irl-mcp.js";
import {createDevOAuthStack} from "./oauth-stack-dev.js";
const origin="https://example.invalid",uri=origin+"/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const persistent=process.env.INT004_POSTGRES_FIXTURE==="1";
const pool=persistent?new (createRequire(import.meta.url)(process.env.INT004_PG_MODULE||"pg").Pool)({host:"127.0.0.1",port:5432,user:"postgres",database:"postgres",password:process.env.PGPASSWORD,max:12,connectionTimeoutMillis:3000}):null;
const query=createDevPgQuery((pool??{query:async()=>{throw Error("fixture disabled");}}) as DevPgPool);
afterAll(async()=>{if(pool)await pool.end();});
describe("isolated OAuth stack E2E",()=>{
 it("verifies session, consent, PKCE, token and MCP guard",async()=>{
 const h=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),p=Buffer.from(JSON.stringify({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:"00000000-0000-0000-0000-000000000001",go_irl_user_key:"00000000-0000-0000-0000-000000000001",exp:Math.floor(Date.now()/1000)+300})).toString("base64url");
 const auth="Bearer "+h+"."+p+"."+createHmac("sha256","fixture").update(h+"."+p).digest("base64url");
 const stack=createDevOAuthStack({sessionSecret:"fixture",tokenKey:Buffer.alloc(32,7),issuer:origin,origin,redirects:{client:[uri]},query:persistent?query:undefined,lookup:async key=>({id:key,user_key:key})},mcpHandler(async()=>Response.json({items:[{id:"fixture-city"}]}),()=>true));
 const req=(body:Record<string,string>)=>new Request(origin,{method:"POST",headers:{authorization:auth,origin},body:new URLSearchParams(body)});
 const a=await stack.begin(req({response_type:"code",code_challenge_method:"S256",client_id:"client",redirect_uri:uri,code_challenge:c,state:"fixture"}));expect(a.status).toBe(200);
 const {csrf}=await a.json();const approvals=await Promise.all(Array.from({length:8},()=>stack.consent(req({csrf,decision:"approve"}))));expect(approvals.filter(x=>x.status===200)).toHaveLength(1);const b=approvals.find(x=>x.status===200)!;const {code}=await b.json();
 const params={grant_type:"authorization_code",code,client_id:"client",redirect_uri:uri,code_verifier:v};
 const tokens=await Promise.all(Array.from({length:8},()=>stack.token(req(params))));expect(tokens.filter(x=>x.status===200)).toHaveLength(1);const t=tokens.find(x=>x.status===200)!;const {access_token}=await t.json();
 expect((await stack.token(req(params))).status).toBe(400);
 expect((await stack.token(new Request(origin,{method:"POST",body:"x"}))).status).toBe(415);
 expect((await stack.token(req({x:"x".repeat(4097)}))).status).toBe(413);
 expect((await stack.token(new Request(origin,{method:"POST",body:new URLSearchParams("grant_type=authorization_code&grant_type=authorization_code")}))).status).toBe(400);
 expect((await stack.mcp(new Request(origin+"/mcp"))).status).toBe(401);
 const call=(method:string,params?:unknown)=>stack.mcp(new Request(origin+"/mcp",{method:"POST",headers:{authorization:"Bearer "+access_token,"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}));
 const r=await call("tools/list");expect(r.status).toBe(200);expect((await r.json()).result.tools).toHaveLength(8);
 const result=await call("tools/call",{name:"list_cities",arguments:{language:"cs"}});expect((await result.json()).result.structuredContent.items).toEqual([{id:"fixture-city"}]);
 });
 it.skipIf(!persistent)("enforces persistent quota and cleans expired rows",async()=>{
 const {postgresOAuthStore}=await import("./oauth-postgres-dev.js");
 const user="00000000-0000-0000-0000-000000000002",resource=origin+"/quota";
 const store=postgresOAuthStore(query,{client:[uri]},resource);
 const results=await Promise.allSettled(Array.from({length:24},()=>store.begin({user,session:"fixture",params:"fixture"})));
 expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(20);
 await query("update oauth_dev_consents set expires_at=now()-interval '1 second' where user_id=$1",[user]);
 await query("select oauth_dev_cleanup()",[]);
 const rows=await query("delete from oauth_dev_consents where user_id=$1 returning digest",[user]);
 expect(rows).toHaveLength(0);
 const attempts=await Promise.all(Array.from({length:124},()=>store.allowToken()));expect(attempts.filter(Boolean)).toHaveLength(120);
 });
 it.skipIf(!persistent)("links verified fixture subject once and rejects conflicting owners",async()=>{
 const {createChatGPTLink}=await import("./chatgpt-link-dev.js");
 const issuer="https://provider.example.invalid",aud="fixture-client",a="00000000-0000-0000-0000-000000000003",b="00000000-0000-0000-0000-000000000004";
 const link=createChatGPTLink(query,issuer,aud,async token=>JSON.parse(token));
 const nonce=await link.begin(a,"session-a");
 const token=JSON.stringify({iss:issuer,aud,sub:"fixture-subject",nonce,exp:Math.floor(Date.now()/1000)+60});
 expect(await link.link(a,"wrong",nonce,token,true)).toBe("denied");
 expect(await link.link(a,"session-a",nonce,token,false)).toBe("denied");
 const results=await Promise.all(Array.from({length:8},()=>link.link(a,"session-a",nonce,token,true)));
 expect(results.filter(x=>x==="linked")).toHaveLength(1);
 const n2=await link.begin(b,"session-b");
 expect(await link.link(b,"session-b",n2,JSON.stringify({...JSON.parse(token),nonce:n2}),true)).toBe("conflict");
 expect(await link.link(b,"session-b",n2,JSON.stringify({...JSON.parse(token),nonce:n2}),true)).toBe("denied");
 });
 it.skipIf(!persistent)("isolates provider clients and looks up canonical fixture accounts",async()=>{
 const {createChatGPTLink}=await import("./chatgpt-link-dev.js");
 const {createDevAccountLookup}=await import("./oauth-account-lookup-dev.js");
 const id="00000000-0000-0000-0000-000000000005",issuer="https://provider.example.invalid";
 await query("insert into oauth_dev_accounts(id,user_key) values ($1,$2)",[id,"canonical-fixture"]);
 const lookup=createDevAccountLookup(query);
 expect(await lookup("canonical-fixture")).toEqual({id,user_key:"canonical-fixture"});
 expect(await lookup("missing")).toBeNull();
 for(const aud of ["client-a","client-b"]){const link=createChatGPTLink(query,issuer,aud,async token=>JSON.parse(token));const nonce=await link.begin(id,"session");expect(await link.link(id,"session",nonce,JSON.stringify({iss:issuer,aud,sub:"same-subject",nonce,exp:Math.floor(Date.now()/1000)+60}),true)).toBe("linked");}
 const rows=await query("select client_id from oauth_dev_provider_links where issuer=$1 and subject=$2",[issuer,"same-subject"]);expect(rows).toHaveLength(2);
 });
});

import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {createHmac} from "node:crypto";
import {describe,it,expect} from "vitest";
import {mcpHandler} from "./go-irl-mcp.js";
import {createDevOAuthStack} from "./oauth-stack-dev.js";
const origin="https://example.invalid",uri=origin+"/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const persistent=process.env.INT004_POSTGRES_FIXTURE==="1";
const query=async(sql:string,params:readonly string[])=>{
 const statement=sql.replace(/\$(\d+)/g,(_,n:string)=>"'"+params[Number(n)-1].replace(/'/g,"''")+"'");
 const returning=/ returning /i.test(statement);
 const command=returning?"with changed as ("+statement+") select coalesce(json_agg(changed),'[]'::json) from changed":statement;
 const {stdout}=await promisify(execFile)("psql",["-h","localhost","-U","postgres","-Atq","-v","ON_ERROR_STOP=1","-c",command]);
 return returning?JSON.parse(stdout):[];
};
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
 });
});

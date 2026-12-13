import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createOpenAICallback,openAIEndpoints} from "./openai-callback-dev.js";
const origin="https://fixture.invalid",clientId="oaiapp_fixture";
const pair=generateKeyPairSync("rsa",{modulusLength:2048});
const enc=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
function fixture(method:"none"|"client_secret_basic"="none",enabled=true){
 let now=Date.now(),nonce="",exchange=0,links=0,body="",auth="",override:Record<string,unknown>={},owner="user",conflict=false;
 const subject="subject";
 const rows=new Map<string,Parameters<Parameters<typeof createOpenAICallback>[0]["store"]["put"]>[2]>();
 const fetcher:typeof fetch=async(input,init)=>{
  const url=String(input);
  if(url===openAIEndpoints.discovery)return Response.json({issuer:openAIEndpoints.issuer,jwks_uri:openAIEndpoints.jwks});
  if(url===openAIEndpoints.jwks)return Response.json({keys:[{...pair.publicKey.export({format:"jwk"}),kid:"fixture",alg:"RS256"}]});
  expect(url).toBe(openAIEndpoints.token);exchange++;body=String(init?.body);auth=new Headers(init?.headers).get("authorization")??"";
  const data=enc({alg:"RS256",kid:"fixture"})+"."+enc({iss:openAIEndpoints.issuer,aud:clientId,sub:subject,nonce,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+120,...override});
  return Response.json({id_token:data+"."+sign("RSA-SHA256",Buffer.from(data),pair.privateKey).toString("base64url")});
 };
 const handler=createOpenAICallback({enabled,origin,clientId,clientAuth:method==="none"?{method}:{method,secret:"fixture-secret"},now:()=>now,fetcher,authenticate:async(r)=>r.headers.get("x-fixture-session")==="yes"?{user:owner,session:"session"}:null,store:{async put(s,b,t){rows.set(s+b,t);},async consume(s,b){const t=rows.get(s+b)??null;rows.delete(s+b);return t;}},async linkExisting(user,issuer,client,sub){expect([user,issuer,client,sub]).toEqual(["user",openAIEndpoints.issuer,clientId,subject]);links++;return conflict?"conflict":"linked";}});
 async function start(){const r=await handler(new Request(origin+"/auth/openai/start",{method:"POST",headers:{origin,"x-fixture-session":"yes"}}));expect(r.status).toBe(303);const u=new URL(r.headers.get("location")!);nonce=u.searchParams.get("nonce")!;const cookie=r.headers.get("set-cookie")!.split(";")[0];return {state:u.searchParams.get("state")!,challenge:u.searchParams.get("code_challenge")!,cookie};}
 function callback(s:Awaited<ReturnType<typeof start>>,suffix="",cookie=s.cookie,session="yes"){return handler(new Request(origin+"/auth/openai/callback?state="+s.state+"&code=fixture"+suffix,{headers:{cookie,"x-fixture-session":session}}));}
 return {handler,start,callback,stats:()=>({exchange,links,body,auth}),advance:()=>{now+=600001;},bad:(v:Record<string,unknown>)=>{override=v;},switchUser:()=>{owner="other";},conflict:()=>{conflict=true;}};
}
describe("INT004A OpenAI OAuth callback fixture",()=>{
 it("exchanges code with original PKCE and links only existing identity; replay denied",async()=>{const f=fixture(),s=await f.start();expect((await f.callback(s)).status).toBe(200);const p=new URLSearchParams(f.stats().body);expect(createHash("sha256").update(p.get("code_verifier")!).digest("base64url")).toBe(s.challenge);expect(p.get("redirect_uri")).toBe(origin+"/auth/openai/callback");expect(f.stats().auth).toBe("");expect((await f.callback(s)).status).toBe(400);expect(f.stats().links).toBe(1);});
 it("uses confidential Basic authentication without body secret",async()=>{const f=fixture("client_secret_basic"),s=await f.start();expect((await f.callback(s)).status).toBe(200);expect(f.stats().auth).toBe("Basic "+Buffer.from(clientId+":fixture-secret").toString("base64"));expect(f.stats().body).not.toContain("fixture-secret");});
 it("rejects state, cookie, duplicate code, expiry and denial",async()=>{const f=fixture();let s=await f.start();expect((await f.callback({...s,state:"a".repeat(43)})).status).toBe(400);expect((await f.callback(s,"","bad")).status).toBe(400);expect((await f.callback(s,"&code=duplicate")).status).toBe(400);s=await f.start();f.advance();expect((await f.callback(s)).status).toBe(400);s=await f.start();expect((await f.callback(s,"&error=access_denied")).status).toBe(400);expect(f.stats().exchange).toBe(0);});
 it("rejects changed canonical account and absent session",async()=>{const f=fixture();let s=await f.start();expect((await f.callback(s,"",s.cookie,"no")).status).toBe(403);s=await f.start();f.switchUser();expect((await f.callback(s)).status).toBe(403);expect(f.stats().exchange).toBe(0);});
 it("rejects invalid provider proof and conflict",async()=>{const f=fixture();for(const bad of [{nonce:"wrong"},{iss:"wrong"},{aud:"wrong"},{exp:1}]){const s=await f.start();f.bad(bad);expect((await f.callback(s)).status).not.toBe(200);}expect(f.stats().links).toBe(0);const s=await f.start();f.bad({});f.conflict();expect((await f.callback(s)).status).toBe(409);});
 it("disabled handler and cross-origin start fail closed",async()=>{const f=fixture("none",false);expect((await f.handler(new Request(origin+"/auth/openai/start"))).status).toBe(404);const g=fixture();expect((await g.handler(new Request(origin+"/auth/openai/start",{method:"POST",headers:{origin:"https://other.invalid"}}))).status).toBe(403);});
});

import {createHmac,generateKeyPairSync,sign,randomUUID} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {describe,it,expect} from "vitest";
import {createChatGPTLink} from "./chatgpt-link-dev.js";
import {createLinkSession} from "./chatgpt-link-session-dev.js";
import {createProviderVerifier} from "./provider-token-dev.js";

const exec=promisify(execFile);
const issuer="https://fixture.invalid", audience="fixture-client", secret="isolated-fixture-secret";
const pair=generateKeyPairSync("rsa",{modulusLength:2048});
const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
const enc=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString("base64url");
const seconds=()=>Math.floor(Date.now()/1000);
function request(id=a,override:Record<string,unknown>={},key=secret){
 const data=enc({alg:"HS256",typ:"JWT"})+"."+enc({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:id,go_irl_user_key:id,exp:seconds()+120,jti:randomUUID(),...override});
 return new Request("https://fixture.invalid",{headers:{authorization:"Bearer "+data+"."+createHmac("sha256",key).update(data).digest("base64url")}});
}
function token(nonce:string,sub=randomUUID(),override:Record<string,unknown>={}){
 const data=enc({alg:"RS256",kid:"fixture"})+"."+enc({iss:issuer,aud:audience,sub,nonce,iat:seconds(),exp:seconds()+120,...override});
 return data+"."+sign("RSA-SHA256",Buffer.from(data),pair.privateKey).toString("base64url");
}
const lookup=async(key:string)=>[a,b].includes(key)?{id:key,user_key:key}:null;
const verify=createProviderVerifier(issuer,audience,new Map([["fixture",pair.publicKey]]));
describe("INT004A session boundary",()=>{
 it("denies missing, forged, expired, wrong issuer/audience/role and noncanonical sessions before any write",async()=>{
  let writes=0;
  const link=createChatGPTLink(async()=>{writes++;return [];},issuer,audience,verify);
  const adapter=createLinkSession(secret,lookup,link);
  for(const r of [new Request("https://fixture.invalid"),request(a,{},"wrong"),request(a,{exp:seconds()-1}),request(a,{iss:"other"}),request(a,{aud:"other"}),request(a,{role:"anon"}),request(a,{go_irl_user_key:b}),request("unknown")]){
   expect(await adapter.begin(r)).toBeNull();
   expect(await adapter.complete(r,"a".repeat(43),"invalid",true)).toBe("denied");
  }
  expect(writes).toBe(0);
 });
 it("fails closed if canonical lookup fails",async()=>{
  const link=createChatGPTLink(async()=>{throw Error("unexpected write");},issuer,audience,verify);
  const adapter=createLinkSession(secret,async()=>{throw Error("lookup unavailable");},link);
  expect(await adapter.begin(request())).toBeNull();
 });
});

// Only the ephemeral CI service is addressable. No URL or remote credentials accepted.
async function sql(statement:string):Promise<string>{
 const {stdout}=await exec("psql",["-X","-h","127.0.0.1","-p","5432","-U","postgres","-d","int004a_fixture","-v","ON_ERROR_STOP=1","-Atq","-c",statement],{env:{...process.env,PGPASSWORD:"fixture-only"},timeout:10000});
 return stdout.trim();
}
// Test-only bridge: encode parameters as hex SQL literals, never concatenate raw input.
async function query(statement:string,params:readonly string[]):Promise<Record<string,unknown>[]>{
 const bound=statement.replace(/\$(\d+)/g,(_,n:string)=>{
  const value=params[Number(n)-1];
  if(typeof value!=="string")throw Error("missing parameter");
  const literal="convert_from(decode('"+Buffer.from(value).toString("hex")+"','hex'),'UTF8')";
  return ((statement.startsWith("insert")&&n==="2")||(!statement.startsWith("insert")&&n==="2"))?"("+literal+")::uuid":literal;
 });
 const out=await sql(bound);
 return out?[{status:out}]:[];
}
describe.skipIf(process.env.INT004A_POSTGRES_FIXTURE!=="1")("INT004A PostgreSQL session integration",()=>{
 it("binds signed session, denies wrong session/user/consent, and atomically consumes concurrent replay",async()=>{
  const adapter=createLinkSession(secret,lookup,createChatGPTLink(query,issuer,audience,verify));
  const r=request(), n=await adapter.begin(r);
  expect(n).not.toBeNull();if(!n)throw Error("nonce missing");
  const sub=randomUUID(),t=token(n,sub);
  expect(await adapter.complete(request(a),n,t,true)).toBe("denied");
  expect(await adapter.complete(request(b),n,t,true)).toBe("denied");
  expect(await adapter.complete(r,n,t,false)).toBe("denied");
  const outcomes=await Promise.all(Array.from({length:8},()=>adapter.complete(r,n,t,true)));
  expect(outcomes.filter(x=>x==="linked")).toHaveLength(1);
  expect(outcomes.filter(x=>x==="denied")).toHaveLength(7);
  expect(await sql("select count(*) from oauth_dev_provider_links where subject='"+sub+"'")).toBe("1");
 },30000);
 it("preserves one owner under concurrent competing accounts",async()=>{
  const adapter=createLinkSession(secret,lookup,createChatGPTLink(query,issuer,audience,verify));
  const r=request(a),s=request(b),n=await adapter.begin(r),m=await adapter.begin(s);
  if(!n||!m)throw Error("nonce missing");
  const sub=randomUUID();
  const result=await Promise.all([adapter.complete(r,n,token(n,sub),true),adapter.complete(s,m,token(m,sub),true)]);
  expect(result.sort()).toEqual(["conflict","linked"]);
  expect(await sql("select count(*) from oauth_dev_provider_links where subject='"+sub+"'")).toBe("1");
 },30000);
});

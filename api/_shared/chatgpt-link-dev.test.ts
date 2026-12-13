import {createHash,generateKeyPairSync,sign} from "node:crypto";
import assert from "node:assert/strict";
import {describe,it} from "vitest";
import {createChatGPTLink} from "./chatgpt-link-dev.js";
import {createProviderVerifier} from "./provider-token-dev.js";

const issuer="https://fixture.invalid",audience="fixture-client";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
const sessionA="a".repeat(64),sessionB="b".repeat(64);
const pair=generateKeyPairSync("rsa",{modulusLength:2048});
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
function fixture(){
 let now=1700000000000,writes=0;
 const challenges=new Map<string,{user:string;session:string;expiry:number;consumed:boolean}>();
 const links=new Map<string,string>();
 const query=async(sql:string,p:readonly string[]):Promise<Record<string,unknown>[]>=>{
  writes++;
  if(sql.startsWith("insert into oauth_dev_link_challenges")){
   challenges.set(p[0],{user:p[1],session:p[2],expiry:now+60000,consumed:false});return [];
  }
  assert.ok(sql.startsWith("with consumed as (update oauth_dev_link_challenges"));
  const row=challenges.get(p[0]);
  if(!row||row.user!==p[1]||row.session!==p[2]||row.expiry<=now||row.consumed)return [{status:"denied"}];
  row.consumed=true;
  const key=JSON.stringify([p[3],p[5],p[4]]),existing=links.get(key);
  if(existing&&existing!==p[1])return [{status:"conflict"}];
  links.set(key,p[1]);return [{status:"linked"}];
 };
 const verify=createProviderVerifier(issuer,audience,new Map([["fixture",pair.publicKey]]),()=>now);
 const link=createChatGPTLink(query,issuer,audience,verify,()=>now);
 const token=(nonce:string,override:Record<string,unknown>={})=>{
  const enc=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const data=enc({alg:"RS256",kid:"fixture"})+"."+enc({iss:issuer,aud:audience,sub:"stable-subject",nonce,iat:now/1000,exp:now/1000+120,...override});
  return data+"."+sign("RSA-SHA256",Buffer.from(data),pair.privateKey).toString("base64url");
 };
 return {link,token,links,challenges,writes:()=>writes,advance:(ms:number)=>{now+=ms;}};
}
describe("INT004 DEV ChatGPT linking boundary (fixture store)",()=>{
 it("links only on explicit approval and denies replay",async()=>{
  const f=fixture(),n=await f.link.begin(a,sessionA),t=f.token(n);
  const before=f.writes();
  assert.equal(await f.link.link(a,sessionA,n,t,false),"denied");
  assert.equal(await f.link.link(a,sessionA,n,t,"true" as unknown as boolean),"denied");
  assert.equal(f.writes(),before);
  assert.equal(await f.link.link(a,sessionA,n,t,true),"linked");
  assert.equal(await f.link.link(a,sessionA,n,t,true),"denied");
  assert.equal(f.links.size,1);
 });
 it("rejects a different GO IRL user and session",async()=>{
  const f=fixture(),n=await f.link.begin(a,sessionA),t=f.token(n);
  assert.equal(await f.link.link(b,sessionA,n,t,true),"denied");
  assert.equal(await f.link.link(a,sessionB,n,t,true),"denied");
  assert.equal(await f.link.link(a,sessionA,n,t,true),"linked");
 });
 it("rejects wrong issuer, audience, nonce, expired claims and tampering",async()=>{
  const f=fixture(),n=await f.link.begin(a,sessionA),before=f.writes();
  for(const override of [{iss:"https://other.invalid"},{aud:"another-client"},{nonce:"wrong"},{exp:1700000000}]){
   assert.equal(await f.link.link(a,sessionA,n,f.token(n,override),true),"denied");
  }
  const parts=f.token(n).split(".");parts[1]=Buffer.from(JSON.stringify({sub:"forged"})).toString("base64url");
  assert.equal(await f.link.link(a,sessionA,n,parts.join("."),true),"denied");
  assert.equal(f.writes(),before);
 });
 it("rejects an expired challenge even with a valid fresh token",async()=>{
  const f=fixture(),n=await f.link.begin(a,sessionA);f.advance(61000);
  assert.equal(await f.link.link(a,sessionA,n,f.token(n),true),"denied");
  assert.equal(f.links.size,0);
 });
 it("does not transfer a subject to another account",async()=>{
  const f=fixture(),n=await f.link.begin(a,sessionA),m=await f.link.begin(b,sessionB);
  assert.equal(await f.link.link(a,sessionA,n,f.token(n),true),"linked");
  assert.equal(await f.link.link(b,sessionB,m,f.token(m),true),"conflict");
  assert.deepEqual([...f.links.values()],[a]);
  assert.equal(f.challenges.get(hash(m))?.consumed,true);
 });
 it("fails closed on malformed binding, nonce or unexpected database result",async()=>{
  const f=fixture();await assert.rejects(f.link.begin(a,"invalid"));
  const n=await f.link.begin(a,sessionA),t=f.token(n),before=f.writes();
  assert.equal(await f.link.link(a,"invalid",n,t,true),"denied");
  assert.equal(await f.link.link(a,sessionA,"!".repeat(43),t,true),"denied");
  assert.equal(f.writes(),before);
  const verify=createProviderVerifier(issuer,audience,new Map([["fixture",pair.publicKey]]),()=>1700000000000);
  const bad=createChatGPTLink(async()=>[{status:"linked"},{status:"linked"}],issuer,audience,verify,()=>1700000000000);
  assert.equal(await bad.link(a,sessionA,n,t,true),"denied");
 });
});
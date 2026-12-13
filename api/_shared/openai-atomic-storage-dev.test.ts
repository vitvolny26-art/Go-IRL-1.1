import {randomBytes,randomUUID} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {describe,it,expect} from "vitest";
import {createOpenAIAtomicStorage} from "./openai-atomic-storage-dev.js";
const exec=promisify(execFile);
const hex=()=>randomBytes(32).toString("hex"),opaque=()=>randomBytes(32).toString("base64url");
const client="oaiapp_fixture",issuer="https://auth.openai.com";
async function sql(s:string){const {stdout}=await exec("psql",["-X","-h","127.0.0.1","-p","5432","-U","postgres","-d","int004a_fixture","-v","ON_ERROR_STOP=1","-Atq","-c",s],{env:{...process.env,PGPASSWORD:"fixture-only"},timeout:10000});return stdout.trim();}
async function query(s:string,p:readonly string[]){
 const bound=s.replace(/\$(\d+)/g,(_,n:string)=>"convert_from(decode('"+Buffer.from(p[Number(n)-1]).toString("hex")+"','hex'),'UTF8')");
 if(s.startsWith("with active"))return [{status:await sql(bound)}];
 const out=await sql("with result as ("+bound+") select row_to_json(result) from result");
 return out?out.split("\n").map(x=>JSON.parse(x) as Record<string,unknown>):[];
}
async function account(active=true){const id=randomUUID();await sql("insert into oauth_dev_openai_accounts values ('"+id+"',"+active+")");return id;}
describe.skipIf(process.env.INT004A_POSTGRES_FIXTURE!=="1")("OpenAI atomic PostgreSQL storage",()=>{
 it("one-time consume across eight connections, bound to browser and client",async()=>{
 const user=await account(),state=hex(),browser=hex(),tx={user,session:hex(),nonce:opaque(),verifier:opaque(),expires:Date.now()+590000};
 const a=createOpenAIAtomicStorage(query,client);await a.store.put(state,browser,tx);
 expect(await a.store.consume(state,hex())).toBeNull();
 expect(await createOpenAIAtomicStorage(query,"oaiapp_other").store.consume(state,browser)).toBeNull();
 const results=await Promise.all(Array.from({length:8},()=>a.store.consume(state,browser)));
 expect(results.filter(Boolean)).toEqual([tx]);
 },30000);
 it("denies inactive and expired transactions",async()=>{
 const user=await account(false),a=createOpenAIAtomicStorage(query,client),tx={user,session:hex(),nonce:opaque(),verifier:opaque(),expires:Date.now()+590000};
 await expect(a.store.put(hex(),hex(),tx)).rejects.toThrow();
 const active=await account(),state=hex(),browser=hex();await a.store.put(state,browser,{...tx,user:active});
 await sql("update oauth_dev_openai_transactions set expires_at=now()-interval '1 second' where state_digest='"+state+"'");
 expect(await a.store.consume(state,browser)).toBeNull();
 },30000);
 it("one canonical owner, no account creation, inactive denied",async()=>{
 const a=createOpenAIAtomicStorage(query,client),u=await account(),v=await account(),inactive=await account(false),sub=randomUUID();
 expect(await a.linkExisting(randomUUID(),issuer,client,sub)).toBe("denied");
 expect(await a.linkExisting(inactive,issuer,client,sub)).toBe("denied");
 const outcomes=await Promise.all([a.linkExisting(u,issuer,client,sub),a.linkExisting(v,issuer,client,sub)]);
 expect(outcomes.sort()).toEqual(["conflict","linked"]);
 expect(await sql("select count(*) from oauth_dev_openai_links where subject='"+sub+"'")).toBe("1");
 },30000);
});

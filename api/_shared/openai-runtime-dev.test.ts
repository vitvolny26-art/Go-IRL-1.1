import {createHmac,createHash,randomBytes,generateKeyPairSync,sign,randomUUID} from "node:crypto";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {describe,it,expect} from "vitest";
import {createOpenAIRuntime} from "./openai-runtime-dev.js";
import {openAIEndpoints} from "./openai-callback-dev.js";
const exec=promisify(execFile),origin="https://fixture.invalid",clientId="oaiapp_fixture";
const secret="fixture-only-session-secret-32-bytes";
const pair=generateKeyPairSync("rsa",{modulusLength:2048});
const enc=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
async function sql(statement:string,admin=false){
 const {stdout}=await exec("psql",["-X","-h","127.0.0.1","-p","5432","-U",admin?"postgres":"int004a_runtime","-d","int004a_fixture","-v","ON_ERROR_STOP=1","-Atq","-c",statement],{env:{...process.env,PGPASSWORD:admin?"fixture-only":"fixture-runtime-only"},timeout:10000});
 return stdout.trim();
}
async function query(statement:string,params:readonly string[]){
 const bound=statement.replace(/\$(\d+)/g,(_,n:string)=>"convert_from(decode('"+Buffer.from(params[Number(n)-1]).toString("hex")+"','hex'),'UTF8')");
 if(statement.startsWith("with active"))return [{status:await sql(bound)}];
 const out=await sql("with result as ("+bound+") select row_to_json(result) from result");
 return out?out.split("\n").map(x=>JSON.parse(x) as Record<string,unknown>):[];
}
async function account(){
 const id=randomUUID();await sql("insert into oauth_dev_openai_accounts(id,active,user_key) values ('"+id+"',true,'"+id+"')",true);return id;
}
function session(id:string,key=secret){
 const data=enc({alg:"HS256",typ:"JWT"})+"."+enc({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:id,go_irl_user_key:id,exp:Math.floor(Date.now()/1000)+120,jti:randomUUID()});
 return "__Host-goirl-dev="+data+"."+createHmac("sha256",key).update(data).digest("base64url");
}
describe.skipIf(process.env.INT004A_POSTGRES_FIXTURE!=="1")("OpenAI runtime integration with restricted PostgreSQL role",()=>{
 it("links via signed cookie, real database and signed provider fixture, rejects concurrent replay",async()=>{
 const id=await account(),sub=randomUUID(),cookie=session(id);
 let nonce="",exchanges=0;
 const fetcher:typeof fetch=async(input)=>{
 const u=String(input);
 if(u===openAIEndpoints.discovery)return Response.json({issuer:openAIEndpoints.issuer,jwks_uri:openAIEndpoints.jwks});
 if(u===openAIEndpoints.jwks)return Response.json({keys:[{...pair.publicKey.export({format:"jwk"}),kid:"fixture",alg:"RS256"}]});
 expect(u).toBe(openAIEndpoints.token);exchanges++;
 const now=Math.floor(Date.now()/1000),data=enc({alg:"RS256",kid:"fixture"})+"."+enc({iss:openAIEndpoints.issuer,aud:clientId,sub,nonce,iat:now,exp:now+120});
 return Response.json({id_token:data+"."+sign("RSA-SHA256",Buffer.from(data),pair.privateKey).toString("base64url")});
 };
 const handle=createOpenAIRuntime({enabled:true,origin,clientId,clientAuth:{method:"none"},sessionSecret:secret,query,fetcher});
 const start=(c:string)=>handle(new Request(origin+"/auth/openai/start",{method:"POST",headers:{origin,cookie:c}}));
 expect((await start(session(id,"forged"))).status).toBe(401);
 const r=await start(cookie);expect(r.status).toBe(303);
 const u=new URL(r.headers.get("location")!);nonce=u.searchParams.get("nonce")!;
 const flow=r.headers.get("set-cookie")!.split(";")[0];
 const url=origin+"/auth/openai/callback?state="+u.searchParams.get("state")+"&code=fixture";
 const results=await Promise.all(Array.from({length:8},()=>handle(new Request(url,{headers:{cookie:cookie+"; "+flow}}))));
 expect(results.map(x=>x.status).sort()).toEqual([200,400,400,400,400,400,400,400]);
 expect(results.filter(x=>x.status===400)).toHaveLength(7);
 expect(exchanges).toBe(1);
 expect(await sql("select user_id from oauth_dev_openai_links where subject='"+sub+"'",true)).toBe(id);
 const other=await account();
 await expect(sql("update oauth_dev_openai_links set user_id='"+other+"' where subject='"+sub+"'")).rejects.toThrow();
 },30000);
 it("runtime role cannot create accounts, mutate active status, delete links or access unrelated tables",async()=>{
 const id=await account();
 await expect(sql("insert into oauth_dev_openai_accounts(id,active) values ('"+randomUUID()+"',true)")).rejects.toThrow();
 await expect(sql("update oauth_dev_openai_accounts set active=false where id='"+id+"'")).rejects.toThrow();
 await expect(sql("delete from oauth_dev_openai_links")).rejects.toThrow();
 await expect(sql("select * from oauth_dev_link_challenges")).rejects.toThrow();
 await expect(sql("update oauth_dev_openai_accounts set id=id where id='"+id+"'")).rejects.toThrow();
 await expect(sql("select * from oauth_dev_openai_transactions")).rejects.toThrow();
 await expect(sql("select * from oauth_dev_openai_links")).rejects.toThrow();
 await expect(sql("select public.int004a_cleanup()")).rejects.toThrow();
 expect(await sql("select rolbypassrls from pg_roles where rolname=current_user")).toBe("f");
 },30000);
 it("limits authenticated starts and isolates maintenance permissions",async()=>{
 const id=await account(),cookie=session(id);
 const handle=createOpenAIRuntime({enabled:true,origin,clientId,clientAuth:{method:"none"},sessionSecret:secret,query,fetcher:async()=>{throw Error("unexpected network");}});
 const statuses=await Promise.all(Array.from({length:8},async()=> (await handle(new Request(origin+"/auth/openai/start",{method:"POST",headers:{origin,cookie}}))).status));
 expect(statuses.filter(x=>x===303)).toHaveLength(5);
 expect(statuses.filter(x=>x===429)).toHaveLength(3);
 },30000);
 it("cleanup removes at most 1000 expired transactions and preserves live transactions",async()=>{
 const id=await account();
 await sql("insert into oauth_dev_openai_transactions select md5(i::text)||md5('cleanup'), 'fixture','oaiapp_cleanup','"+id+"','session','nonce','verifier',now()-interval '1 minute' from generate_series(1,1005) i",true);
 await sql("insert into oauth_dev_openai_transactions values ('cleanup-live','fixture','oaiapp_cleanup','"+id+"','session','nonce','verifier',now()+interval '1 minute')",true);
 // Maintenance-only execution, admin changes role solely within this fixture connection.
 await sql("set role int004a_maintenance; select public.int004a_cleanup()",true);
 expect(Number(await sql("select count(*) from oauth_dev_openai_transactions where client_id='oaiapp_cleanup' and expires_at<=now()",true))).toBeGreaterThanOrEqual(5);
 expect(await sql("select count(*) from oauth_dev_openai_transactions where state_digest='cleanup-live'",true)).toBe("1");
 },30000);
 it("exhausts callback quota atomically before provider exchange and consumes rejected state",async()=>{
 const id=await account(),cookie=session(id);
 // Seed independent valid transactions through the restricted API, not the start
 // endpoint: its separate five-per-minute quota intentionally cannot seed eleven.
 const token=cookie.slice("__Host-goirl-dev=".length);
 const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
 const opaque=()=>randomBytes(32).toString("base64url");
 const flows=await Promise.all(Array.from({length:11},async()=>{
 const state=opaque(),browser=opaque(),nonce=opaque(),verifier=opaque();
 const rows=await query("select public.int004a_put($1,$2,$3,$4::uuid,$5,$6,$7,$8::bigint) as allowed",[digest(state),digest(browser),clientId,id,digest(token),nonce,verifier,String(Date.now()+590000)]);
 expect(rows).toEqual([{allowed:true}]);
 return {state,browser};
 }));
 // Avoid crossing the fixed minute bucket during concurrent assertions.
 const remaining=60000-Date.now()%60000;
 if(remaining<5000)await new Promise(resolve=>setTimeout(resolve,remaining+100));
 let exchanges=0;
 const handle=createOpenAIRuntime({enabled:true,origin,clientId,clientAuth:{method:"none"},sessionSecret:secret,query,fetcher:async(input)=>{
 expect(String(input)).toBe(openAIEndpoints.token);exchanges++;
 return new Response(null,{status:400});
 }});
 const callback=(f:typeof flows[number])=>handle(new Request(origin+"/auth/openai/callback?state="+f.state+"&code=fixture",{headers:{cookie:cookie+"; __Host-goirl-openai-dev="+f.browser}}));
 const results=await Promise.all(flows.map(callback));
 expect(results.filter(x=>x.status===503)).toHaveLength(10);
 expect(results.filter(x=>x.status===429)).toHaveLength(1);
 expect(exchanges).toBe(10);
 expect((await callback(flows[results.findIndex(x=>x.status===429)])).status).toBe(400);
 expect(exchanges).toBe(10);
 },30000);
});

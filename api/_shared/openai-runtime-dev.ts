import {createHash} from "node:crypto";
import {createSessionVerifier} from "./oauth-session-dev.js";
import {createOpenAICallback} from "./openai-callback-dev.js";
import {createOpenAIAtomicStorage} from "./openai-atomic-storage-dev.js";
type Query=(sql:string,params:readonly string[])=>Promise<Record<string,unknown>[]>;
type Config=Omit<Parameters<typeof createOpenAICallback>[0],"store"|"linkExisting"|"authenticate"> & {query:Query;sessionSecret:string};
// Unmounted DEV composition. Only the dedicated host and cookie are accepted.
export function createOpenAIRuntime(config:Config){
 const {query,sessionSecret,...oauth}=config;
 if(sessionSecret.length<32)throw Error("invalid session configuration");
 const lookup=async(key:string)=>{
 const rows=await query("select id::text as id,user_key from oauth_dev_openai_accounts where user_key=$1 and active",[key]);
 const row=rows[0];return rows.length===1&&typeof row.id==="string"&&typeof row.user_key==="string"?{id:row.id,user_key:row.user_key}:null;
 };
 const verify=createSessionVerifier(sessionSecret,lookup,()=>Math.floor((oauth.now??Date.now)()/1000));
 return createOpenAICallback({...oauth,...createOpenAIAtomicStorage(query,oauth.clientId),authenticate:async(r)=>{
 const cookies=(r.headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith("__Host-goirl-dev="));
 if(cookies.length!==1||r.headers.has("authorization"))return null;
 const token=cookies[0].slice("__Host-goirl-dev=".length);
 if(!/^[A-Za-z0-9._-]{1,8192}$/.test(token))return null;
 const user=await verify(new Request(r.url,{headers:{authorization:"Bearer "+token}}));
 return user?{user,session:createHash("sha256").update(token).digest("hex")}:null;
 }});
}

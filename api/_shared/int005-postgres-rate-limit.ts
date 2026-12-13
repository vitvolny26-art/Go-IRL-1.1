/** Redis-free, Postgres-atomic INT005 quota. TEST only until reviewed.
 * Server-side only: never expose SUPABASE_SERVICE_ROLE_KEY to a browser.
 */
import {clientIdentity} from "./int005-rate-limit.js";
type Fetcher=typeof fetch;
export function createPostgresLimiter(env:Record<string,string|undefined>=process.env,transport:Fetcher=fetch){
 return async(request:Request,scope:"mcp"|"catalog"):Promise<Response|null>=>{
  const url=env.INT005_RATE_LIMIT_SUPABASE_URL;
  const key=env.INT005_RATE_LIMIT_SERVICE_ROLE_KEY;
  const unavailable=()=>new Response(JSON.stringify({error:"rate_limit_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Retry-After":"60"}});
  if(!url || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))return unavailable();
  const ip=clientIdentity(request);
  if(ip==="unidentified")return new Response(JSON.stringify({error:"client_identity_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
  const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
  try{
   const r=await transport(url.replace(/\/$/,"")+"/rest/v1/rpc/int005_rate_limit_increment",{
    method:"POST",
    headers:{"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({p_scope:scope,p_identity_hash:hash}),
    signal:AbortSignal.timeout(2500),
   });
   if(!r.ok)return unavailable();
   const count:unknown=await r.json();
   if(typeof count!=="number" || !Number.isSafeInteger(count) || count<1)return unavailable();
   if(count>(scope==="mcp"?60:120))return new Response(JSON.stringify({error:"rate_limited"}),{status:429,headers:{"Content-Type":"application/json","Retry-After":"60","Cache-Control":"no-store"}});
   return null;
  }catch{return unavailable();}
 };
}

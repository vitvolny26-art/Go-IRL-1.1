import {exactRedirect} from "./oauth-pkce.js";
import type {postgresOAuthStore} from "./oauth-postgres-dev.js";
import {randomBytes,createHash} from "node:crypto";
import {createSessionVerifier} from "./oauth-session-dev.js";
import {createDevOAuthHandlers} from "./oauth-dev-endpoints.js";
import {DevAuthorizationCodes} from "./oauth-code-dev.js";
async function boundedBody(request:Request):Promise<string|null>{
 const reader=request.body?.getReader();if(!reader)return "";
 const decoder=new TextDecoder();let size=0,body="";
 while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>4096){await reader.cancel();return null;}body+=decoder.decode(part.value,{stream:true});}
 return body+decoder.decode();
}

export function createConsentFlow(secret:string,lookup:Parameters<typeof createSessionVerifier>[1],redirects:Readonly<Record<string,readonly string[]>>,origin:string,issueToken:(identity:{userId:string;clientId:string})=>Promise<string>,store?:ReturnType<typeof postgresOAuthStore>){
 const authenticate=createSessionVerifier(secret,lookup);
 const handlers=createDevOAuthHandlers(store??new DevAuthorizationCodes(redirects),authenticate,issueToken,store?()=>store.allowToken():undefined);
 const pending=new Map<string,{user:string;session:string;params:string;expires:number}>();
 const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
 const reply=(status:number,body:unknown)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
 const decision=(request:Request,p:URLSearchParams,grant:{params:string})=>{
  if(p.getAll("decision").length!==1)return reply(403,{error:"access_denied"});
  if(p.get("decision")==="approve"){
   return handlers.authorize(new Request(request.url,{method:"POST",
     headers:{authorization:request.headers.get("authorization")||""},body:grant.params}));
  }
  if(p.get("decision")!=="deny")return reply(403,{error:"access_denied"});
  const params=new URLSearchParams(grant.params), client=params.get("client_id")||"",
    redirect=params.get("redirect_uri")||"",state=params.get("state");
  // Only a valid, consumed, session-bound consent may report denial to the registered callback.
  if(!state||[...params.keys()].some(k=>params.getAll(k).length!==1)||
    !Object.hasOwn(redirects,client)||!exactRedirect(redirect,redirects[client]))return reply(403,{error:"access_denied"});
  return reply(200,{oauth_denied:true,redirect_uri:redirect,state});
 };
 return {
 async begin(request:Request){
  if(request.method!=="POST"||request.headers.get("origin")!==origin)return reply(403,{error:"access_denied"});
  const user=await authenticate(request);if(!user)return reply(401,{error:"login_required"});
  const params=await boundedBody(request);if(params===null)return reply(413,{error:"invalid_request"});
  if(store){try{return reply(200,{csrf:await store.begin({user,session:digest(request.headers.get("authorization")||""),params}),consent_required:true});}catch{return reply(503,{error:"temporarily_unavailable"});}}
  for(const [k,v] of pending)if(v.expires<=Date.now())pending.delete(k);
  if(pending.size>=1000)return reply(503,{error:"temporarily_unavailable"});
  const csrf=randomBytes(32).toString("base64url");
  pending.set(digest(csrf),{user,session:digest(request.headers.get("authorization")||""),params,expires:Date.now()+60000});
  return reply(200,{csrf,consent_required:true});
 },
 async consent(request:Request){
  if(request.method!=="POST"||request.headers.get("origin")!==origin)return reply(403,{error:"access_denied"});
  const user=await authenticate(request);if(!user)return reply(401,{error:"login_required"});
  const body=await boundedBody(request);if(body===null)return reply(413,{error:"invalid_request"});
  const p=new URLSearchParams(body);
  if(store){try{const grant=await store.consume(p.get("csrf")||"",user,digest(request.headers.get("authorization")||""));if(!grant)return reply(403,{error:"access_denied"});return decision(request,p,grant);}catch{return reply(503,{error:"temporarily_unavailable"});}}
  const key=digest(p.get("csrf")||""),grant=pending.get(key);
  if(!grant||grant.expires<=Date.now()||grant.user!==user||grant.session!==digest(request.headers.get("authorization")||""))return reply(403,{error:"access_denied"});
  pending.delete(key);
  return decision(request,p,grant);
 },
 token:handlers.token
 };
}

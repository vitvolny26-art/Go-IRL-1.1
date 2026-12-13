import {createHash,randomBytes} from "node:crypto";
import {createDiscoveredVerifier} from "./provider-jwks-dev.js";
export const openAIEndpoints={issuer:"https://auth.openai.com",authorize:"https://auth.openai.com/api/accounts/authorize",token:"https://auth.openai.com/api/accounts/oauth/token",discovery:"https://auth.openai.com/.well-known/openid-configuration",jwks:"https://auth.openai.com/.well-known/jwks.json"} as const;
const random=()=>randomBytes(32).toString("base64url");
const digest=(v:string)=>createHash("sha256").update(v).digest("hex");
const opaque=/^[A-Za-z0-9_-]{43}$/;
const cookieName="__Host-goirl-openai-dev";
type Transaction={user:string;session:string;nonce:string;verifier:string;expires:number};
type Store={put:(state:string,browser:string,tx:Transaction)=>Promise<void>;consume:(state:string,browser:string)=>Promise<Transaction|null>};
type Auth=(r:Request)=>Promise<{user:string;session:string}|null>;
type Link=(user:string,issuer:string,client:string,subject:string)=>Promise<"linked"|"conflict"|"denied">;
type Config={rateLimit?:(user:string,phase:"start"|"callback")=>Promise<boolean>;enabled:boolean;origin:string;clientId:string;clientAuth:{method:"none"}|{method:"client_secret_basic";secret:string};store:Store;authenticate:Auth;linkExisting:Link;fetcher?:typeof fetch;now?:()=>number};
const cookie=(value:string,age:number)=>cookieName+"="+value+"; Path=/; Max-Age="+age+"; Secure; HttpOnly; SameSite=Lax";
const security={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"};
const response=(status:number,body:string,clear=false)=>new Response(body,{status,headers:{...security,"Content-Type":"text/plain; charset=utf-8",...(clear?{"Set-Cookie":cookie("",0)}:{})}});
function browserCookie(r:Request){const matches=(r.headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(cookieName+"="));const value=matches.length===1?matches[0].slice(cookieName.length+1):"";return opaque.test(value)?value:null;}
async function identityToken(r:Response){if(!r.ok||!r.body)throw Error("token exchange failed");const reader=r.body.getReader(), chunks:Uint8Array[]=[];let size=0;while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>65536){await reader.cancel();throw Error("oversize response");}chunks.push(x.value);}const parsed=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(typeof parsed.id_token!=="string"||parsed.id_token.length>16384)throw Error("invalid token response");return parsed.id_token;}
// Unmounted DEV handler. Store must atomically consume; linkExisting must enforce unique identity and active canonical account in one transaction.
export function createOpenAICallback(config:Config){
 const {origin,clientId,clientAuth,store,authenticate,linkExisting}=config;
 const fetcher=config.fetcher??fetch,now=config.now??Date.now;
 const callback=origin+"/auth/openai/callback";
 const valid=()=>{try{const u=new URL(origin);return config.enabled===true&&u.origin===origin&&u.protocol==="https:"&&u.hostname!=="go-irl.fun"&&!u.hostname.endsWith(".go-irl.fun")&&/^oaiapp_[A-Za-z0-9_-]+$/.test(clientId)&&(clientAuth.method==="none"||(clientAuth.method==="client_secret_basic"&&!!clientAuth.secret));}catch{return false;}};
 const verify=createDiscoveredVerifier(openAIEndpoints.issuer,clientId,openAIEndpoints.discovery,openAIEndpoints.jwks,fetcher,now);
 return async(r:Request)=>{
  if(!valid())return response(404,"Not found");
  const url=new URL(r.url);if(url.origin!==origin)return response(404,"Not found");
  try{
   if(url.pathname==="/auth/openai/start"){
    if(r.method!=="POST"||r.headers.get("origin")!==origin)return response(403,"Denied");
    const account=await authenticate(r);if(!account?.user||!account.session)return response(401,"Denied");
    if(config.rateLimit&&!await config.rateLimit(account.user,"start"))return response(429,"Rate limited");
    const state=random(),browser=random(),nonce=random(),verifier=random();
    await store.put(digest(state),digest(browser),{user:account.user,session:account.session,nonce,verifier,expires:now()+600000});
    const target=new URL(openAIEndpoints.authorize);target.search=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:"code",scope:"openid profile email",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256",nonce}).toString();
    return new Response(null,{status:303,headers:{...security,Location:target.href,"Set-Cookie":cookie(browser,600)}});
   }
   if(url.pathname!=="/auth/openai/callback"||r.method!=="GET")return response(404,"Not found");
   const browser=browserCookie(r),state=url.searchParams.get("state");
   if(!browser||!state||!opaque.test(state)||url.searchParams.getAll("state").length!==1)return response(400,"Denied",true);
   const tx=await store.consume(digest(state),digest(browser));
   if(!tx||tx.expires<=now()||url.searchParams.has("error"))return response(400,"Denied",true);
   const account=await authenticate(r);
   if(!account||account.user!==tx.user||account.session!==tx.session)return response(403,"Denied",true);
   if(config.rateLimit&&!await config.rateLimit(account.user,"callback"))return response(429,"Rate limited",true);
   const code=url.searchParams.get("code");
   if(!code||code.length>4096||url.searchParams.getAll("code").length!==1)return response(400,"Denied",true);
   const headers:Record<string,string>={accept:"application/json","content-type":"application/x-www-form-urlencoded"};
   if(clientAuth.method==="client_secret_basic"){const form=(v:string)=>new URLSearchParams({v}).toString().slice(2);headers.authorization="Basic "+Buffer.from(form(clientId)+":"+form(clientAuth.secret)).toString("base64");}
   const result=await fetcher(openAIEndpoints.token,{method:"POST",headers,body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:callback,client_id:clientId,code_verifier:tx.verifier}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
   const claims=await verify(await identityToken(result));
   if(claims.nonce!==tx.nonce||claims.sub.length>255)return response(403,"Denied",true);
   const current=await authenticate(r);if(!current||current.user!==tx.user||current.session!==tx.session)return response(403,"Denied",true);
   const linked=await linkExisting(tx.user,claims.iss,clientId,claims.sub);
   return response(linked==="linked"?200:409,linked==="linked"?"Linked":"Denied",true);
  }catch{return response(503,"Unavailable",true);}
 };
}

import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";

export const testSupabaseOrigin = "https://fgajrdwtpvmhgnxhwjqs.supabase.co";
export const googleStartPath = "/oauth/google/start";
export const googleCallbackPath = "/oauth/google/callback";
const flowCookie = "__Host-goirl-google-dev";
const sessionCookie = "__Host-goirl-dev";
const ttl = 300;
const headers = {"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const opaque = /^[A-Za-z0-9_-]{43}$/;
const googleSubject = /^[0-9]{1,64}$/;

type Account = {id:string; user_key:string};
type Config = {
  issuer:string;
  publicKey:string;
  secret:string;
  validate:(url:URL)=>Promise<boolean>;
  lookup:(subject:string)=>Promise<Account|null>;
  fetcher?:typeof fetch;
  now?:()=>number;
};
type Pending = {verifier:string; resume:string; expires:number};
type CallbackStage = "flow" | "token" | "identity" | "lookup" | "session";
const knownFailureCodes = new Set([
  "ENOTFOUND","EAI_AGAIN","ECONNREFUSED","ECONNRESET","ENETUNREACH","ETIMEDOUT",
  "ERR_TLS_CERT_ALTNAME_INVALID","UNABLE_TO_VERIFY_LEAF_SIGNATURE","SELF_SIGNED_CERT_IN_CHAIN",
  "CERT_HAS_EXPIRED","28P01","42501","42883","57014","XX000","TimeoutError",
]);
function failureCode(error:unknown):string {
  const err=error as {code?:unknown;name?:unknown;cause?:{code?:unknown}}|null|undefined;
  return [err?.code,err?.cause?.code,err?.name].find((candidate):candidate is string=>
    typeof candidate==="string"&&knownFailureCodes.has(candidate))??"unknown";
}
const encode = (value:unknown)=>Buffer.from(JSON.stringify(value)).toString("base64url");
const cookie = (key:string,value:string,maxAge:number)=>
  `${key}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
const reply = (status:number,message:string,clear=false) => {
  const h=new Headers({...headers,"Content-Type":"text/plain; charset=utf-8",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"});
  if(clear) h.append("Set-Cookie",cookie(flowCookie,"",0));
  return new Response(message,{status,headers:h});
};

export function createDevGoogleLogin(config:Config) {
  const {issuer,publicKey,secret,validate,lookup}=config;
  const now=config.now??(()=>Math.floor(Date.now()/1000));
  const fetcher=config.fetcher??fetch;
  const callback=issuer+googleCallbackPath;
  const mac=(value:string)=>createHmac("sha256",secret).update(value).digest("base64url");
  const signFlow=(flow:Pending)=>{
    const data=encode(flow);
    return data+"."+mac("goirl-int004-google-flow:"+data);
  };
  function readFlow(request:Request):Pending|null {
    const matches=(request.headers.get("cookie")??"").split(";").map(c=>c.trim())
      .filter(c=>c.startsWith(flowCookie+"="));
    if(matches.length!==1)return null;
    const raw=matches[0].slice(flowCookie.length+1);
    if(raw.length>3800)return null;
    const [data,signature,...extra]=raw.split(".");
    if(extra.length||!data||!signature||!opaque.test(signature))return null;
    if(!timingSafeEqual(Buffer.from(signature),Buffer.from(mac("goirl-int004-google-flow:"+data))))return null;
    const p=JSON.parse(Buffer.from(data,"base64url").toString("utf8")) as Pending;
    return opaque.test(p.verifier)&&Number.isSafeInteger(p.expires)&&p.expires>now()&&
      typeof p.resume==="string"&&p.resume.length<=1900?p:null;
  }
  async function getGoogleSubject(code:string,verifier:string,identityStarted:()=>void) {
    const token=await fetcher(testSupabaseOrigin+"/auth/v1/token?grant_type=pkce",{
      method:"POST",headers:{apikey:publicKey,"Content-Type":"application/json"},
      body:JSON.stringify({auth_code:code,code_verifier:verifier}),
      redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000),
    });
    if(!token.ok)return null;
    const t=await token.json() as {access_token?:unknown};
    if(typeof t.access_token!=="string"||!/^[A-Za-z0-9._-]{1,8192}$/.test(t.access_token))return null;
    identityStarted();
    const auth=await fetcher(testSupabaseOrigin+"/auth/v1/user",{
      headers:{apikey:publicKey,Authorization:"Bearer "+t.access_token},
      redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000),
    });
    if(!auth.ok)return null;
    const u=await auth.json() as {id?:unknown; is_anonymous?:boolean;
      identities?:Array<{provider?:string;provider_id?:string;identity_data?:{sub?:string}}>};
    if(typeof u.id!=="string"||!u.id||u.is_anonymous||!Array.isArray(u.identities))return null;
    const identities=u.identities.filter(i=>i?.provider==="google");
    if(identities.length!==1)return null;
    const {provider_id,identity_data}=identities[0], subject=provider_id??identity_data?.sub;
    if(typeof subject!=="string"||!googleSubject.test(subject)||
      (provider_id&&identity_data?.sub&&provider_id!==identity_data.sub))return null;
    return subject;
  }
  return async(request:Request)=>{
    const url=new URL(request.url);
    if(url.origin!==issuer)return reply(404,"Не найдено.");
    if(request.method!=="GET")return reply(405,"Метод не поддерживается.");
    if(url.pathname===googleStartPath){
      const resume=new URL("/oauth/authorize"+url.search,issuer);
      if(resume.search.length>1900||!await validate(resume))return reply(400,"Некорректный запрос OAuth.");
      const verifier=randomBytes(32).toString("base64url");
      const target=new URL(testSupabaseOrigin+"/auth/v1/authorize");
      target.search=new URLSearchParams({provider:"google",redirect_to:callback,
        code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"s256",
        scopes:"openid email profile"}).toString();
      const flow=signFlow({verifier,resume:resume.search,expires:now()+ttl});
      return new Response(null,{status:303,headers:{...headers,Location:target.href,
        "Set-Cookie":cookie(flowCookie,flow,ttl)}});
    }
    if(url.pathname!==googleCallbackPath)return reply(404,"Не найдено.");
    let stage:CallbackStage="flow";
    try {
      const flow=readFlow(request), code=url.searchParams.get("code");
      if(!flow||url.searchParams.getAll("code").length!==1||!code||
        !/^[A-Za-z0-9_-]{1,512}$/.test(code)||url.searchParams.has("error")) {
        return reply(401,"Вход не подтверждён. Начните заново.",true);
      }
      const resume=new URL("/oauth/authorize"+flow.resume,issuer);
      if(!await validate(resume))return reply(400,"Некорректный запрос OAuth.",true);
      stage="token";
      const subject=await getGoogleSubject(code,flow.verifier,()=>{stage="identity";});
      if(!subject)return reply(401,"Google не подтвердил вход. Начните заново.",true);
      stage="lookup";
      const account=await lookup(subject);
      if(!account)return reply(403,"У Google-аккаунта нет активной привязки к существующему профилю GO IRL TEST. Новый профиль не создан.",true);
      stage="session";
      const unsigned=encode({alg:"HS256",typ:"JWT"})+"."+encode({iss:"go-irl-supabase-edge",
        aud:"authenticated",role:"authenticated",sub:account.id,go_irl_user_key:account.user_key,exp:now()+ttl});
      const h=new Headers({...headers,Location:resume.href});
      h.append("Set-Cookie",cookie(flowCookie,"",0));
      h.append("Set-Cookie",cookie(sessionCookie,unsigned+"."+mac(unsigned),ttl));
      return new Response(null,{status:303,headers:h});
    } catch(error) {
      // Only fixed stage and allowlisted codes; never log exception text or OAuth request data.
      console.warn("[INT004] Google TEST callback failure",stage,failureCode(error));
      return reply(503,"Тестовый вход временно недоступен.",true);
    }
  };
}

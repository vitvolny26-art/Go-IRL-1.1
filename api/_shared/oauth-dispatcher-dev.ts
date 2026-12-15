import {createDevOAuthStack} from "./oauth-stack-dev.js";
import {createOAuthHttp} from "./oauth-http-dev.js";
import {createDevAccountLookup} from "./oauth-account-lookup-dev.js";
import {createDevPgQuery,type DevPgPool} from "./oauth-pg-driver-dev.js";
import {createDevGoogleLogin,googleStartPath,googleCallbackPath} from "./oauth-google-dev.js";
import {devOAuthMetadata} from "./oauth-discovery-dev.js";

type Config = {
  environment: "development";
  issuer: string;
  sessionSecret: string;
  tokenKey: Buffer;
  pool: DevPgPool;
  redirects: Readonly<Record<string, readonly string[]>>;
  googlePublicKey?:string;
  googleFetcher?:typeof fetch;
};
const headers = {"Cache-Control":"no-store","Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff"};
const fail = (status:number) => new Response(null,{status,headers});

// Mount only on a dedicated DEV host. The login adapter owns the Secure,
// HttpOnly, SameSite=Lax __Host-goirl-dev cookie. Never forward cookies to MCP.
export function createDevDispatcher(config:Config) {
  const {issuer,redirects,sessionSecret,tokenKey}=config;
  if(config.environment!=="development" || sessionSecret.length<32) throw Error("invalid_configuration");
  devOAuthMetadata(issuer);
  const query=createDevPgQuery(config.pool);
  const stack=createDevOAuthStack({issuer,origin:issuer,sessionSecret,tokenKey,redirects,query,lookup:createDevAccountLookup(query)});
  const http=createOAuthHttp(issuer,redirects,stack);
  const validateAuthorize = (url:URL)=>{
    const p=url.searchParams,c=p.get("client_id")??"";
    return url.origin===issuer&&url.pathname==="/oauth/authorize"&&url.search.length<=4096&&
      /^[A-Za-z0-9_.:-]{1,128}$/.test(c)&&/^[A-Za-z0-9_-]{43}$/.test(p.get("code_challenge")??"")&&
      (!p.has("scope")||p.get("scope")==="catalog:read")&&
      (!p.has("resource")||p.get("resource")===issuer+"/mcp");
  };
  const fullValidate=async (url:URL)=>validateAuthorize(url)&&(await http(new Request(url))).ok;
  const google=config.googlePublicKey?createDevGoogleLogin({issuer,publicKey:config.googlePublicKey,secret:sessionSecret,
    validate:fullValidate,fetcher:config.googleFetcher,lookup:async subject=>{
      const rows=await query("select id,user_key from int004_google_dev.lookup_account($1)",[subject]);
      return rows.length===1&&typeof rows[0].id==="string"&&typeof rows[0].user_key==="string"
        ?{id:rows[0].id,user_key:rows[0].user_key}:null;
    }}):null;
  return async (request:Request):Promise<Response>=>{
    try {
      const url=new URL(request.url);
      if(url.origin!==issuer) return fail(403);
      const path=url.pathname;
      if(path===googleStartPath || path===googleCallbackPath) return google?await google(request):fail(404);
      if(path==="/oauth/consent/begin") return fail(404);
      if(path!=="/oauth/authorize" && path!=="/oauth/consent"){
        const clean=new Headers(request.headers);
        clean.delete("cookie");
        return await http(new Request(request,{headers:clean}));
      }
      const begin=path==="/oauth/authorize";
      if(request.method!==(begin?"GET":"POST")) return fail(405);
      if(!begin && (request.headers.get("origin")!==issuer || url.search ||
        request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")) return fail(403);
      const cookies=(request.headers.get("cookie")||"").split(";").map(s=>s.trim()).filter(s=>s.startsWith("__Host-goirl-dev="));
      const jwt=cookies[0]?.split("=")[1];
      if(cookies.length!==1 || !jwt || !/^[a-zA-Z0-9._-]{1,8192}$/.test(jwt)) {
        if(!google||!begin)return fail(401);
        if(!await fullValidate(url))return fail(400);
        return new Response(null,{status:303,headers:{...headers,Location:issuer+googleStartPath+url.search}});
      }
      const authorization="Bearer "+jwt;
      if(!begin){
        const h=new Headers(request.headers);
        h.delete("cookie");
        h.set("authorization",authorization);
        const result=await http(new Request(request,{headers:h}));
        if(result.status===403) return new Response("Доступ не предоставлен. Можно закрыть эту вкладку.",{
          status:403,headers:{...headers,"Content-Type":"text/plain; charset=utf-8","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"}
        });
        return result;
      }
      const p=url.searchParams;
      const client=p.get("client_id")||"";
      if(!validateAuthorize(url))return fail(400);
      const check=await http(request);
      if(!check.ok) return check;
      // Only validated parameters can enter the session-bound pending store.
      const pending=await stack.begin(new Request(issuer+"/oauth/consent/begin",{
        method:"POST",headers:{authorization,origin:issuer},body:p
      }));
      if(pending.status===401 && google){
        return new Response(null,{status:303,headers:{...headers,Location:issuer+googleStartPath+url.search}});
      }
      if(!pending.ok) return pending;
      const {csrf}=await pending.json();
      if(!/^[A-Za-z0-9_-]{43}$/.test(csrf)) return fail(503);
      const callback=new URL(p.get("redirect_uri")!).origin;
      return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>GO IRL · DEV</title><main><h1>Разрешить доступ к GO IRL?</h1>
<p>Приложение <strong>${client}</strong> сможет читать каталог в течение 5 минут.</p>
<p>После подтверждения вы перейдёте на ${callback}. Срок действия формы — 60 секунд.</p>
<form action="/oauth/consent" method="post">
<input type="hidden" name="csrf" value="${csrf}">
<button name="decision" value="deny">Отказать</button>
<button name="decision" value="approve">Разрешить чтение</button></form></main></html>`,
        {headers:{...headers,"Content-Type":"text/html; charset=utf-8","X-Frame-Options":"DENY",
          "Content-Security-Policy":"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' "+callback}});
    } catch { return fail(503); }
  };
}

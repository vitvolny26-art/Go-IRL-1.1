import {createSessionVerifier} from "./oauth-session-dev.js";

const headers={"Cache-Control":"no-store","Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff"};
const cookie="__Host-goirl-dev";
const fail=(status:number)=>new Response(null,{status,headers});

// Dedicated DEV bridge from a verified GO IRL bearer session to the
// browser-only OAuth consent cookie. It never accepts a user id from input.
export function createDevSessionAdapter(
  issuer:string,
  secret:string,
  lookup:Parameters<typeof createSessionVerifier>[1]
){
  const verify=createSessionVerifier(secret,lookup);
  return async(request:Request):Promise<Response>=>{
    const url=new URL(request.url);
    if(url.origin!==issuer || url.pathname!=="/oauth/session" || url.search || request.headers.get("origin")!==issuer) return fail(403);
    if(request.method==="DELETE") return new Response(null,{status:204,headers:{...headers,"Set-Cookie":cookie+"=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax"}});
    if(request.method!=="POST") return fail(405);
    if(request.body || Number(request.headers.get("content-length")||"0")!==0) return fail(400);
    const authorization=request.headers.get("authorization")||"";
    if(!await verify(request)) return fail(401);
    const token=authorization.match(/^Bearer ([A-Za-z0-9._-]{1,8192})$/i)?.[1];
    if(!token) return fail(401);
    return new Response(null,{status:204,headers:{...headers,
      "Set-Cookie":cookie+"="+token+"; Path=/; Max-Age=300; Secure; HttpOnly; SameSite=Lax"}});
  };
}

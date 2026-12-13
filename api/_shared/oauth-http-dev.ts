import {devOAuthMetadata} from "./oauth-discovery-dev.js";
import {exactRedirect} from "./oauth-pkce.js";
import type {createDevOAuthStack} from "./oauth-stack-dev.js";
// HTTP transport for dedicated DEV runtime. Never mount with production credentials.
export function createOAuthHttp(issuer:string,redirects:Readonly<Record<string,readonly string[]>>,stack:ReturnType<typeof createDevOAuthStack>){
 const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
 const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
 return async(r:Request)=>{
 const u=new URL(r.url),path=u.pathname;
 if(r.method==="GET"&&path==="/.well-known/oauth-authorization-server")return json({...devOAuthMetadata(issuer),scopes_supported:["catalog:read"]});
 if(r.method==="GET"&&path==="/.well-known/oauth-protected-resource/mcp")return json({resource:issuer+"/mcp",authorization_servers:[issuer],scopes_supported:["catalog:read"]});
 if(path==="/mcp"){const result=await stack.mcp(r);if(result.status!==401)return result;const h=new Headers(result.headers);h.set("WWW-Authenticate",'Bearer resource_metadata="'+issuer+'/.well-known/oauth-protected-resource/mcp"');return new Response(result.body,{status:401,headers:h});}
 if(path==="/oauth/token")return stack.token(r);
 if(path==="/oauth/authorize"&&r.method==="GET"){
 const p=u.searchParams,c=p.get("client_id")||"",redirect=p.get("redirect_uri")||"";
 if(!Object.hasOwn(redirects,c)||!exactRedirect(redirect,redirects[c])||p.get("response_type")!=="code"||p.get("code_challenge_method")!=="S256"||!p.get("state")||[...p.keys()].some(k=>p.getAll(k).length!==1))return json({error:"invalid_request"},400);
 return json({consent_required:true,authorization_parameters:p.toString(),next:"/oauth/consent/begin"});
 }
 if(path==="/oauth/consent/begin")return stack.begin(r);
 if(path==="/oauth/consent"&&r.method==="POST"){
 const result=await stack.consent(r);if(!result.ok)return result;
 const grant=await result.json();const target=new URL(grant.redirect_uri);
 // RFC 9207: bind every redirect response to the same issuer as discovery.
 target.searchParams.delete("code");target.searchParams.delete("error");
 target.searchParams.set("iss",issuer);
 if(grant.oauth_denied===true)target.searchParams.set("error","access_denied");
 else if(typeof grant.code==="string")target.searchParams.set("code",grant.code);
 else return json({error:"temporarily_unavailable"},503);
 if(grant.state)target.searchParams.set("state",grant.state);
 return new Response(null,{status:303,headers:{...headers,Location:target.href}});
 }
 return json({error:"not_found"},404);
 };
}

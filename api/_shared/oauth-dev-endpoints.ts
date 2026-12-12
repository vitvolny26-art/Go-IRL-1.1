// Isolated handlers, not registered in public routing.
import {DevAuthorizationCodes} from "./oauth-code-dev.js";
export function createDevOAuthHandlers(codes:{issue:(...args:Parameters<DevAuthorizationCodes['issue']>)=>string|Promise<string>;redeem:(...args:Parameters<DevAuthorizationCodes['redeem']>)=>ReturnType<DevAuthorizationCodes['redeem']>|Promise<ReturnType<DevAuthorizationCodes['redeem']>>},authenticate:(request:Request)=>Promise<string|null>,issueToken:(identity:{userId:string;clientId:string})=>Promise<string>){
 const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","Pragma":"no-cache"}});
 return {
 async authorize(request:Request){
  if(request.method!=="POST")return reply({error:"invalid_request"},405);
  const user=await authenticate(request);
  if(!user)return reply({error:"login_required"},401);
  try{
   const p=new URLSearchParams(await request.text());
   if(p.get("response_type")!=="code"||p.get("code_challenge_method")!=="S256")return reply({error:"invalid_request"},400);
   const code=await codes.issue(user,p.get("client_id")||"",p.get("redirect_uri")||"",p.get("code_challenge")||"");
   return reply({code,state:p.get("state")});
  }catch{return reply({error:"invalid_request"},400);}
 },
 async token(request:Request){
  if(request.method!=="POST")return reply({error:"invalid_request"},405);
  try{
   const p=new URLSearchParams(await request.text());
   if(p.get("grant_type")!=="authorization_code")return reply({error:"unsupported_grant_type"},400);
   const identity=await codes.redeem(p.get("code")||"",p.get("client_id")||"",p.get("redirect_uri")||"",p.get("code_verifier")||"");
   if(!identity)return reply({error:"invalid_grant"},400);
   return reply({access_token:await issueToken(identity),token_type:"Bearer"});
  }catch{return reply({error:"temporarily_unavailable"},503);}
 }
 };
}

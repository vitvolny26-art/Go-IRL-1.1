import {createHmac,timingSafeEqual,randomBytes} from "node:crypto";
// Separate DEV signing key; never reuse GO IRL session signing material.
export function createDevTokens(key:Buffer,issuer:string,audience:string,now=()=>Math.floor(Date.now()/1000)){
 if(key.length<32||!issuer||!audience)throw Error("invalid_configuration");
 const sign=(s:string)=>createHmac("sha256",key).update(s).digest();
 const encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
 return {
 async issue(identity:{userId:string;clientId:string}){
  if(!identity.userId||!identity.clientId)throw Error("invalid_identity");
  const t=now(),s=encode({alg:"HS256",typ:"at+jwt"})+"."+encode({iss:issuer,aud:audience,sub:identity.userId,client_id:identity.clientId,scope:"catalog:read",iat:t,exp:t+300,jti:randomBytes(16).toString("hex")});
  return s+"."+sign(s).toString("base64url");
 },
 verify(token:string){
  try{
   if(token.length>4096)return null;
   const parts=token.split(".");if(parts.length!==3)return null;
   const [h,p,s]=parts,actual=sign(h+"."+p),provided=Buffer.from(s,"base64url");
   if(provided.length!==actual.length||!timingSafeEqual(actual,provided))return null;
   const header=JSON.parse(Buffer.from(h,"base64url").toString()),c=JSON.parse(Buffer.from(p,"base64url").toString());
   if(header.alg!=="HS256"||header.typ!=="at+jwt"||c.iss!==issuer||c.aud!==audience||c.scope!=="catalog:read"||typeof c.sub!=="string"||!c.sub||typeof c.client_id!=="string"||!c.client_id||!Number.isSafeInteger(c.iat)||!Number.isSafeInteger(c.exp)||c.iat>now()||c.exp<=now()||c.exp-c.iat!==300)return null;
   return {userId:c.sub as string,clientId:c.client_id as string};
  }catch{return null;}
 }
 };
}
export function authenticatedDevMcp(verify:ReturnType<typeof createDevTokens>["verify"],handler:(r:Request)=>Promise<Response>){
 return async(r:Request)=>{
  const token=r.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1];
  if(!token||!verify(token))return new Response(null,{status:401,headers:{"WWW-Authenticate":'Bearer realm="go-irl-dev"',"Cache-Control":"no-store"}});
  const headers=new Headers(r.headers);headers.delete("authorization");
  return handler(new Request(r,{headers}));
 };
}

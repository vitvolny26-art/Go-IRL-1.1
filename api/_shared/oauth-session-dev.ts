import {createHmac,timingSafeEqual} from "node:crypto";
// Inject canonical account lookup; no database or environment access in this module.
export function createSessionVerifier(secret:string,lookup:(key:string)=>Promise<{id:string;user_key:string}|null>,now=()=>Math.floor(Date.now()/1000)){
 return async(request:Request):Promise<string|null>=>{
  try{
   const token=request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1];
   if(!secret||!token||token.length>8192)return null;
   const parts=token.split(".");if(parts.length!==3)return null;
   const [h,p,s]=parts;
   const header=JSON.parse(Buffer.from(h,"base64url").toString("utf8"));
   if(header.alg!=="HS256"||header.typ!=="JWT")return null;
   const actual=createHmac("sha256",secret).update(h+"."+p).digest(),provided=Buffer.from(s,"base64url");
   if(provided.length!==actual.length||!timingSafeEqual(actual,provided))return null;
   const c=JSON.parse(Buffer.from(p,"base64url").toString("utf8"));
   if(c.iss!=="go-irl-supabase-edge"||c.aud!=="authenticated"||c.role!=="authenticated"||typeof c.sub!=="string"||!c.sub||typeof c.go_irl_user_key!=="string"||!c.go_irl_user_key||!Number.isSafeInteger(c.exp)||c.exp<=now())return null;
   const user=await lookup(c.go_irl_user_key);
   return user && user.id===c.sub&&user.user_key===c.go_irl_user_key?user.id:null;
  }catch{return null;}
 };
}

import {randomBytes,createHash} from "node:crypto";
import {exactRedirect} from "./oauth-pkce.js";
export type Identity={userId:string;clientId:string};
export type Consent={user:string;session:string;params:string};
export type Query=(sql:string,params:readonly string[])=>Promise<Record<string,unknown>[]>;
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
const random=()=>randomBytes(32).toString("base64url");
const valid=(s:string)=>s.length===43&&!/[^A-Za-z0-9_-]/.test(s);
export function postgresOAuthStore(query:Query,redirects:Readonly<Record<string,readonly string[]>>,resource:string){
 return {
 async allowToken(){
 const rows=await query("insert into oauth_dev_token_rate(resource,bucket,count) values ($1,floor(extract(epoch from now())/60)::bigint,1) on conflict(resource,bucket) do update set count=oauth_dev_token_rate.count+1 where oauth_dev_token_rate.count<120 returning count",[resource]);
 return rows.length===1;
 },
 async issue(userId:string,clientId:string,redirect:string,challenge:string){
  if(!userId||!Object.hasOwn(redirects,clientId)||!exactRedirect(redirect,redirects[clientId])||!valid(challenge))throw Error("invalid_request");
  const code=random();
  await query("insert into oauth_dev_codes(digest,user_id,client_id,redirect_uri,challenge,resource,scopes,expires_at) values ($1,$2,$3,$4,$5,$6,array['catalog:read'],now()+interval '60 seconds')",[digest(code),userId,clientId,redirect,challenge,resource]);
  return code;
 },
 async redeem(code:string,clientId:string,redirect:string,verifier:string):Promise<Identity|null>{
  if(!valid(code)||verifier.length<43||verifier.length>128||/[^A-Za-z0-9._~-]/.test(verifier))return null;
  const challenge=createHash("sha256").update(verifier,"ascii").digest("base64url");
  const rows=await query("update oauth_dev_codes set consumed_at=now() where digest=$1 and client_id=$2 and redirect_uri=$3 and challenge=$4 and resource=$5 and consumed_at is null and expires_at>now() returning user_id,client_id",[digest(code),clientId,redirect,challenge,resource]);
  return rows.length===1?{userId:String(rows[0].user_id),clientId:String(rows[0].client_id)}:null;
 },
 async begin(grant:Consent){
  const allowed=await query("insert into oauth_dev_rate(user_id,resource,bucket,count) values ($1,$2,floor(extract(epoch from now())/60)::bigint,1) on conflict(user_id,resource,bucket) do update set count=oauth_dev_rate.count+1 where oauth_dev_rate.count<20 returning count",[grant.user,resource]);
  if(allowed.length!==1)throw Error("rate_limited");
  const csrf=random();
  await query("insert into oauth_dev_consents(digest,user_id,session_digest,params,resource,expires_at) values ($1,$2,$3,$4,$5,now()+interval '60 seconds')",[digest(csrf),grant.user,grant.session,grant.params,resource]);
  return csrf;
 },
 async consume(csrf:string,user:string,session:string):Promise<Consent|null>{
  if(!valid(csrf))return null;
  const rows=await query("update oauth_dev_consents set consumed_at=now() where digest=$1 and user_id=$2 and session_digest=$3 and resource=$4 and consumed_at is null and expires_at>now() returning params",[digest(csrf),user,session,resource]);
  return rows.length===1?{user,session,params:String(rows[0].params)}:null;
 }
 };
}

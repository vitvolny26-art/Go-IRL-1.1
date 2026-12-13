import {createHash,randomBytes} from "node:crypto";
type Query=(sql:string,params:readonly string[])=>Promise<Record<string,unknown>[]>;
type Claims={iss:string;sub:string;aud:string;exp:number;nonce:string};
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const validBinding=(userId:string,sessionDigest:string)=>typeof userId==="string"&&userId.length>0&&userId.length<=255&&typeof sessionDigest==="string"&&/^[a-f0-9]{64}$/.test(sessionDigest);
// Isolated DEV boundary. verify must cryptographically verify the provider token against trusted keys.
export function createChatGPTLink(query:Query,issuer:string,audience:string,verify:(token:string)=>Promise<Claims>,now=Date.now){
 if(!issuer.startsWith("https://")||!audience)throw Error("invalid configuration");
 return {
 async begin(userId:string,sessionDigest:string){
 if(!validBinding(userId,sessionDigest))throw Error("invalid session binding");
 const nonce=randomBytes(32).toString("base64url");
 await query("insert into oauth_dev_link_challenges(digest,user_id,session_digest,expires_at) values ($1,$2,$3,now()+interval '60 seconds')",[hash(nonce),userId,sessionDigest]);
 return nonce;
 },
 async link(userId:string,sessionDigest:string,nonce:string,token:string,approved:boolean){
 if(approved!==true||!validBinding(userId,sessionDigest)||typeof nonce!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(nonce)||typeof token!=="string"||!token||token.length>16384)return "denied";
 let c:Claims;try{c=await verify(token);}catch{return "denied";}
 if(!c||c.iss!==issuer||c.aud!==audience||typeof c.sub!=="string"||!c.sub||c.sub.length>255||c.nonce!==nonce||!Number.isSafeInteger(c.exp)||c.exp<=Math.floor(now()/1000))return "denied";
 const rows=await query("with consumed as (update oauth_dev_link_challenges set consumed_at=now() where digest=$1 and user_id=$2 and session_digest=$3 and consumed_at is null and expires_at>now() returning user_id), linked as (insert into oauth_dev_provider_links(issuer,client_id,subject,user_id) select $4,$6,$5,user_id from consumed on conflict(issuer,client_id,subject) do update set user_id=oauth_dev_provider_links.user_id where oauth_dev_provider_links.user_id=excluded.user_id returning user_id) select case when exists(select 1 from linked) then 'linked' when exists(select 1 from consumed) then 'conflict' else 'denied' end as status",[hash(nonce),userId,sessionDigest,issuer,c.sub,audience]);
 const status=rows.length===1?rows[0].status:null;
 return status==="linked"||status==="conflict"?status:"denied";
 }
 };
}

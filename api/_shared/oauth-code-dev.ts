// Isolated in-memory DEV fixture; never use as a distributed authorization store.
import {randomBytes,createHash} from "node:crypto";
import {verifyS256,exactRedirect} from "./oauth-pkce.js";
type Grant={userId:string;clientId:string;redirect:string;challenge:string;expires:number};
export class DevAuthorizationCodes {
 private grants=new Map<string,Grant>();
 constructor(private readonly redirects:Readonly<Record<string,readonly string[]>>,private readonly now=Date.now){}
 issue(userId:string,clientId:string,redirect:string,challenge:string){
  if(!userId||!Object.hasOwn(this.redirects,clientId)||!exactRedirect(redirect,this.redirects[clientId])||!/^[A-Za-z0-9_-]{43}$/.test(challenge))throw Error("invalid_request");
  for(const [key,g] of this.grants)if(g.expires<=this.now())this.grants.delete(key);
  if(this.grants.size>=1000)throw Error("temporarily_unavailable");
  const code=randomBytes(32).toString("base64url");
  this.grants.set(this.key(code),{userId,clientId,redirect,challenge,expires:this.now()+60000});
  return code;
 }
 redeem(code:string,clientId:string,redirect:string,verifier:string){
  if(!/^[A-Za-z0-9_-]{43}$/.test(code))return null;
  const key=this.key(code),g=this.grants.get(key);
  if(!g)return null;
  if(g.expires<=this.now()){this.grants.delete(key);return null;}
  if(g.clientId!==clientId||g.redirect!==redirect||!verifyS256(verifier,g.challenge))return null;
  this.grants.delete(key);
  return {userId:g.userId,clientId:g.clientId};
 }
 private key(code:string){return createHash("sha256").update(code).digest("hex");}
}

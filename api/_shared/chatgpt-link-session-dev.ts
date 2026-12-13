import {createHash} from "node:crypto";
import {createSessionVerifier} from "./oauth-session-dev.js";
import type {createChatGPTLink} from "./chatgpt-link-dev.js";
// Caller supplies canonical account lookup, never a user ID from request body.
export function createLinkSession(secret:string,lookup:Parameters<typeof createSessionVerifier>[1],link:ReturnType<typeof createChatGPTLink>){
 const authenticate=createSessionVerifier(secret,lookup);
 const digest=(r:Request)=>createHash("sha256").update(r.headers.get("authorization")||"").digest("hex");
 return {
 async begin(r:Request){const user=await authenticate(r);return user?link.begin(user,digest(r)):null;},
 async complete(r:Request,nonce:string,token:string,approved:boolean){const user=await authenticate(r);return user?link.link(user,digest(r),nonce,token,approved):"denied";}
 };
}

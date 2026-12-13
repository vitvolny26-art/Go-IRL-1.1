import {createPublicKey} from "node:crypto";
import {createProviderVerifier} from "./provider-token-dev.js";
// Explicit trusted discovery and JWKS URLs; no token-directed network access.
export function createDiscoveredVerifier(issuer:string,audience:string,discovery:string,jwks:string,fetcher:typeof fetch=fetch,now=Date.now){
 for(const url of [issuer,discovery,jwks]){const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||u.hash)throw Error("invalid configuration");}
 let keys=new Map<string,ReturnType<typeof createPublicKey>>(),expires=0,last=-Infinity,pending:Promise<void>|undefined;
 async function read(url:string){
 const r=await fetcher(url,{redirect:"error",signal:AbortSignal.timeout(5000)});if(!r.ok)throw Error("provider unavailable");
 const reader=r.body?.getReader();if(!reader)throw Error("empty response");
 let size=0;const chunks:Uint8Array[]=[];while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>65536){await reader.cancel();throw Error("oversize response");}chunks.push(x.value);}
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }
 async function refresh(){
 if(pending)return pending;
 if(now()-last<10000)throw Error("refresh throttled");last=now();
 pending=(async()=>{const d=await read(discovery);if(d.issuer!==issuer||d.jwks_uri!==jwks)throw Error("discovery mismatch");
 const j=await read(jwks);if(!Array.isArray(j.keys)||j.keys.length>32)throw Error("invalid JWKS");
 const next=new Map<string,ReturnType<typeof createPublicKey>>();
 for(const k of j.keys){if(k.kty!=="RSA"||(k.alg&&k.alg!=="RS256")||(k.use&&k.use!=="sig")||typeof k.kid!=="string"||!k.kid)continue;
 if(next.has(k.kid))throw Error("duplicate kid");const key=createPublicKey({key:k,format:"jwk"});if((key.asymmetricKeyDetails?.modulusLength??0)<2048)throw Error("weak key");next.set(k.kid,key);}
 if(!next.size)throw Error("no keys");keys=next;expires=now()+300000;
 })();try{await pending;}finally{pending=undefined;}
 }
 return async(token:string)=>{if(token.length>16384)throw Error("invalid token");const h=JSON.parse(Buffer.from(token.split(".")[0],"base64url").toString());if(h.alg!=="RS256"||typeof h.kid!=="string")throw Error("invalid header");if(now()>=expires||!keys.has(h.kid))await refresh();return createProviderVerifier(issuer,audience,keys,now)(token);};
}

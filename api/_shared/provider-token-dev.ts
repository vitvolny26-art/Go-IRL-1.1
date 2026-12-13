import {createPublicKey,verify} from "node:crypto";
// DEV verifier for explicitly trusted RSA keys; no token-supplied key URLs.
export function createProviderVerifier(issuer:string,audience:string,keys:ReadonlyMap<string,ReturnType<typeof createPublicKey>>,now=Date.now){
 return async(token:string)=>{
 if(token.length>16384)throw Error("invalid token");
 const parts=token.split(".");if(parts.length!==3||parts.some(p=>!p||/[^A-Za-z0-9_-]/.test(p)))throw Error("invalid token");
 const [h,p,s]=parts;const header=JSON.parse(Buffer.from(h,"base64url").toString());
 const key=keys.get(header.kid);
 if(header.alg!=="RS256"||!key||key.asymmetricKeyType!=="rsa"||header.crit!==undefined||!verify("RSA-SHA256",Buffer.from(h+"."+p),key,Buffer.from(s,"base64url")))throw Error("invalid signature");
 const c=JSON.parse(Buffer.from(p,"base64url").toString()),t=Math.floor(now()/1000);
 if(c.iss!==issuer||!(c.aud===audience||(Array.isArray(c.aud)&&c.aud.length===1&&c.aud[0]===audience))||typeof c.sub!=="string"||!c.sub||typeof c.nonce!=="string"||!Number.isSafeInteger(c.exp)||c.exp<=t||!Number.isSafeInteger(c.iat)||c.iat>t+5||(c.nbf!==undefined&&(!Number.isSafeInteger(c.nbf)||c.nbf>t)))throw Error("invalid claims");
 return {iss:issuer,aud:audience,sub:c.sub,nonce:c.nonce,exp:c.exp};
 };
}

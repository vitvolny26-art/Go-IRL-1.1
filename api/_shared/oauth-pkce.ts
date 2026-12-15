// DEV building block only; not an authorization server or exposed route.
import {createHash,timingSafeEqual} from "node:crypto";
const verifierPattern=/^[A-Za-z0-9._~-]{43,128}$/;
const challengePattern=/^[A-Za-z0-9_-]{43}$/;
export function verifyS256(verifier:string,challenge:string):boolean {
 if(verifier.length<43||verifier.length>128||challenge.length!==43||/[^A-Za-z0-9._~-]/.test(verifier)||!verifierPattern.test(verifier)||!challengePattern.test(challenge))return false;
 const actual=createHash("sha256").update(verifier,"ascii").digest("base64url");
 return timingSafeEqual(Buffer.from(actual),Buffer.from(challenge));
}
export function exactRedirect(uri:string,registered:readonly string[]):boolean {
 try {const u=new URL(uri);return u.protocol==="https:"&&!u.username&&!u.password&&!u.hash&&registered.includes(uri);}catch{return false;}
}

import {generateKeyPairSync,sign} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createDiscoveredVerifier} from "./provider-jwks-dev.js";
describe("DEV JWKS rotation",()=>{it("refreshes trusted keys and rejects removed keys",async()=>{
 const issuer="https://fixture.invalid",discovery=issuer+"/discovery",jwks=issuer+"/keys";
 const a=generateKeyPairSync("rsa",{modulusLength:2048}),b=generateKeyPairSync("rsa",{modulusLength:2048});
 let now=1700000000000,kid="a",key=a;
 const fetcher:typeof fetch=async(input)=>Response.json(String(input)===discovery?{issuer,jwks_uri:jwks}:{keys:[{...key.publicKey.export({format:"jwk"}),kid,alg:"RS256"}]});
 const verify=createDiscoveredVerifier(issuer,"client",discovery,jwks,fetcher,()=>now);
 const token=()=>{const enc=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");const data=enc({alg:"RS256",kid})+"."+enc({iss:issuer,aud:"client",sub:"fixture",nonce:"nonce",iat:now/1000,exp:now/1000+120});return data+"."+sign("RSA-SHA256",Buffer.from(data),key.privateKey).toString("base64url");};
 const old=token();expect((await verify(old)).sub).toBe("fixture");now+=11000;kid="b";key=b;expect((await verify(token())).sub).toBe("fixture");await expect(verify(old)).rejects.toThrow();
});});

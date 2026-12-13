import {generateKeyPairSync,sign} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createProviderVerifier} from "./provider-token-dev.js";
describe("DEV provider cryptographic verification",()=>{
 it("accepts trusted signature and rejects tampering and wrong claims",async()=>{
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const issuer="https://auth.example.invalid",aud="fixture",now=1700000000000;
 const verify=createProviderVerifier(issuer,aud,new Map([["fixture",publicKey]]),()=>now);
 const claims={iss:issuer,aud:[aud],sub:"subject",nonce:"nonce",iat:now/1000,exp:now/1000+60};
 const encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
 const token=(c:unknown,h={alg:"RS256",kid:"fixture"})=>{const data=encode(h)+"."+encode(c);return data+"."+sign("RSA-SHA256",Buffer.from(data),privateKey).toString("base64url");};
 expect((await verify(token(claims))).sub).toBe("subject");
 for(const c of [{...claims,iss:"wrong"},{...claims,aud:["wrong"]},{...claims,exp:now/1000},{...claims,iat:now/1000+100}])await expect(verify(token(c))).rejects.toThrow();
 await expect(verify(token(claims,{alg:"none",kid:"fixture"}))).rejects.toThrow();
 const parts=token(claims).split(".");parts[1]=encode({...claims,sub:"tampered"});await expect(verify(parts.join("."))).rejects.toThrow();
 });
});

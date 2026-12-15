import {describe,it,expect} from "vitest";
import {DevAuthorizationCodes} from "./oauth-code-dev.js";
const uri="https://example.invalid/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
describe("isolated authorization code flow",()=>{
 it("binds existing identity and rejects replay",()=>{const s=new DevAuthorizationCodes({client:[uri]});const code=s.issue("existing-user","client",uri,c);expect(s.redeem(code,"client",uri,v)).toEqual({userId:"existing-user",clientId:"client"});expect(s.redeem(code,"client",uri,v)).toBeNull();});
 it("rejects wrong client redirect and verifier",()=>{const s=new DevAuthorizationCodes({client:[uri]});const code=s.issue("u","client",uri,c);expect(s.redeem(code,"other",uri,v)).toBeNull();expect(s.redeem(code,"client",uri+"?x=1",v)).toBeNull();expect(s.redeem(code,"client",uri,"x".repeat(43))).toBeNull();expect(s.redeem(code,"client",uri,v)).not.toBeNull();});
 it("expires codes",()=>{let t=0;const s=new DevAuthorizationCodes({client:[uri]},()=>t);const code=s.issue("u","client",uri,c);t=60000;expect(s.redeem(code,"client",uri,v)).toBeNull();});
 it("rejects unknown client and missing identity",()=>{const s=new DevAuthorizationCodes({client:[uri]});expect(()=>s.issue("u","other",uri,c)).toThrow();expect(()=>s.issue("","client",uri,c)).toThrow();});
});

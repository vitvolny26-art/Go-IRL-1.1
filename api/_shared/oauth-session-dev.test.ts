import {createHmac} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createSessionVerifier} from "./oauth-session-dev.js";
import {devOAuthMetadata} from "./oauth-discovery-dev.js";
const claims={iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:"existing",go_irl_user_key:"key",exp:200};
const req=(c:object=claims,secret="fixture")=>{const h=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),p=Buffer.from(JSON.stringify(c)).toString("base64url");return new Request("https://example.invalid",{headers:{authorization:"Bearer "+h+"."+p+"."+createHmac("sha256",secret).update(h+"."+p).digest("base64url")}});};
const verify=createSessionVerifier("fixture",async()=>({id:"existing",user_key:"key"}),()=>100);
describe("DEV session and discovery",()=>{
 it("accepts existing canonical account",async()=>expect(await verify(req())).toBe("existing"));
 it("rejects wrong signature",async()=>expect(await verify(req(claims,"wrong"))).toBeNull());
 it("rejects expiry",async()=>expect(await verify(req({...claims,exp:100}))).toBeNull());
 it("rejects wrong audience",async()=>expect(await verify(req({...claims,aud:"wrong"}))).toBeNull());
 it("rejects mismatched canonical identity",async()=>expect(await verify(req({...claims,sub:"other"}))).toBeNull());
 it("advertises S256 only",()=>expect(devOAuthMetadata("https://example.invalid").code_challenge_methods_supported).toEqual(["S256"]));
 it("rejects insecure issuer",()=>expect(()=>devOAuthMetadata("http://example.invalid")).toThrow());
});

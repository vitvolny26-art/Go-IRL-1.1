import {createHmac} from "node:crypto";
import {describe,expect,it} from "vitest";
import {verifyBeautyContactTrustedSession} from "./beauty-contact-trusted-session";
const secret = "synthetic-only-go-irl-jwt-secret", now=1_800_000_000;
const sub="d1510c43-9ca4-4c12-96bd-cfdf99f594d5";
const claims={iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub,go_irl_user_key:"google:fixture",iat:now-10,exp:now+100};
const mint=(patch:Record<string,unknown>={},key=secret,header:Record<string,unknown>={alg:"HS256",typ:"JWT"})=>{
 const head=Buffer.from(JSON.stringify(header)).toString("base64url"),body=Buffer.from(JSON.stringify({...claims,...patch})).toString("base64url");
 return head+"."+body+"."+createHmac("sha256",key).update(head+"."+body).digest("base64url");
};
describe("masters contact trusted GO IRL Edge JWT",()=>{
 it("validates a real signed provider or Telegram application token",()=>{
  expect(verifyBeautyContactTrustedSession(mint(),secret,now)).toEqual({subject:sub,userKey:"google:fixture"});
  expect(verifyBeautyContactTrustedSession(mint({go_irl_user_key:"telegram:12345"}),secret,now)).toEqual({subject:sub,userKey:"telegram:12345"});
 });
 it.each([
  {iss:"https://other.invalid"}, {aud:"anon"}, {role:"service_role"}, {sub:"not-uuid"}, {go_irl_user_key:""}, {iat:now+1}, {exp:now}, {nbf:now+1}
 ])("rejects invalid signed claims %j", patch=>expect(verifyBeautyContactTrustedSession(mint(patch),secret,now)).toBeNull());
 it("rejects wrong secret, tampered, malformed and non-HS256 tokens",()=>{
  expect(verifyBeautyContactTrustedSession(mint({},"wrong"),secret,now)).toBeNull();
  const token=mint(),parts=token.split(".");
  expect(verifyBeautyContactTrustedSession(parts[0]+"."+Buffer.from(JSON.stringify({...claims,go_irl_user_key:"forged"})).toString("base64url")+"."+parts[2],secret,now)).toBeNull();
  expect(verifyBeautyContactTrustedSession(mint({},secret,{alg:"none",typ:"JWT"}),secret,now)).toBeNull();
  expect(verifyBeautyContactTrustedSession("not-a-jwt",secret,now)).toBeNull();
 });
});

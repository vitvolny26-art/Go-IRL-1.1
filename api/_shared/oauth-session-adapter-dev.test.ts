import {createHmac} from "node:crypto";
import {describe,expect,it} from "vitest";
import {createDevSessionAdapter} from "./oauth-session-adapter-dev.js";

const origin="https://example.invalid",secret="s".repeat(32);
const id="00000000-0000-0000-0000-000000000001";
const h=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url");
const p=Buffer.from(JSON.stringify({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",
  sub:id,go_irl_user_key:id,exp:Math.floor(Date.now()/1000)+300})).toString("base64url");
const token=h+"."+p+"."+createHmac("sha256",secret).update(h+"."+p).digest("base64url");
const adapter=createDevSessionAdapter(origin,secret,async key=>key===id?{id,user_key:id}:null);
const request=(method:string,authorization?:string,requestOrigin=origin,body?:string)=>new Request(origin+"/oauth/session",{
  method,headers:{origin:requestOrigin,...authorization?{authorization:"Bearer "+authorization}:{},
    ...body?{"content-type":"text/plain"}:{}},body
});
describe("DEV OAuth browser session adapter",()=>{
  it("creates a short lived host-only cookie only from a verified canonical account",async()=>{
    const result=await adapter(request("POST",token));
    expect(result.status).toBe(204);
    const cookie=result.headers.get("set-cookie");
    expect(cookie).toContain("__Host-goirl-dev="+token);
    expect(cookie).toContain("Max-Age=300");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });
  it("rejects foreign origin, invalid session, body and query",async()=>{
    expect((await adapter(request("POST",token,"https://other.invalid"))).status).toBe(403);
    expect((await adapter(request("POST",token+"x"))).status).toBe(401);
    expect((await adapter(request("POST",token,origin,"x"))).status).toBe(400);
    expect((await adapter(new Request(origin+"/oauth/session?x=1",{method:"POST",headers:{origin,authorization:"Bearer "+token}}))).status).toBe(403);
  });
  it("clears the consent cookie without accepting identity input",async()=>{
    const result=await adapter(request("DELETE"));
    expect(result.status).toBe(204);
    expect(result.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});


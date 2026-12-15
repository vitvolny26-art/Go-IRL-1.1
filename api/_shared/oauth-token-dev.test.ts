import {describe,it,expect} from "vitest";
import {createDevTokens,authenticatedDevMcp} from "./oauth-token-dev.js";
const key=Buffer.alloc(32,7),issuer="https://example.invalid",aud=issuer+"/mcp",identity={userId:"existing",clientId:"client"};
describe("DEV scoped token",()=>{
 it("verifies issued identity",async()=>{const t=createDevTokens(key,issuer,aud);expect(t.verify(await t.issue(identity))).toEqual(identity);});
 it("rejects expired token",async()=>{let now=100;const t=createDevTokens(key,issuer,aud,()=>now),token=await t.issue(identity);now=400;expect(t.verify(token)).toBeNull();});
 it("rejects wrong audience and signing key",async()=>{const token=await createDevTokens(key,issuer,aud).issue(identity);expect(createDevTokens(key,issuer,"other").verify(token)).toBeNull();expect(createDevTokens(Buffer.alloc(32,8),issuer,aud).verify(token)).toBeNull();});
 it("rejects weak signing key",()=>expect(()=>createDevTokens(Buffer.alloc(8),issuer,aud)).toThrow());
 it("guards MCP and strips token before delegation",async()=>{const t=createDevTokens(key,issuer,aud),h=authenticatedDevMcp(t.verify,async r=>new Response(r.headers.has("authorization")?"leak":"ok"));expect((await h(new Request(aud))).status).toBe(401);expect(await (await h(new Request(aud,{headers:{authorization:"Bearer "+await t.issue(identity)}}))).text()).toBe("ok");});
});

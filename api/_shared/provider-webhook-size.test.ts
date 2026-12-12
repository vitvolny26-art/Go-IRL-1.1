import {describe,it,expect,vi} from "vitest";
import {handleProviderWebhook} from "./provider-webhook.js";
describe("Meta webhook payload bounds",()=>{
it("rejects oversized declared length before signature",async()=>{
const r=await handleProviderWebhook("messenger",new Request("https://example.invalid",{method:"POST",headers:{"content-length":"1048577"},body:"{}"}));
expect(r.status).toBe(413);
});
it("rejects oversized actual body without declared length",async()=>{
const r=await handleProviderWebhook("instagram",new Request("https://example.invalid",{method:"POST",body:"x".repeat(1048577)}));
expect(r.status).toBe(413);
});
it("counts UTF-8 bytes",async()=>{
const r=await handleProviderWebhook("whatsapp",new Request("https://example.invalid",{method:"POST",body:"é".repeat(524289)}));
expect(r.status).toBe(413);
});
});

it("fails closed when shared signing configuration is missing",async()=>{ 
vi.stubEnv("META_APP_SECRET","");
try {
const r=await handleProviderWebhook("messenger",new Request("https://example.invalid",{method:"POST",body:"{}",headers:{"x-hub-signature-256":"sha256="+"0".repeat(64)}}));
expect(r.status).toBe(503);
} finally {vi.unstubAllEnvs();}
});

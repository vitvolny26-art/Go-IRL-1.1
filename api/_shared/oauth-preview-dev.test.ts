import {X509Certificate} from "node:crypto";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";

const issuer="https://int004-test.vercel.app";
const devRef="dev/int002-mcp-reconcile";
const project="fgajrdwtpvmhgnxhwjqs";
const route=(key:string,origin=issuer)=>new Request(`${origin}/api/cinema?route=${key}`);

beforeEach(()=>{
  vi.resetModules();
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF",devRef);
  vi.stubEnv("VERCEL_URL","int004-test.vercel.app");
  vi.stubEnv("INT004_TEST_PROJECT_REF",project);
  vi.stubEnv("INT004_CLIENT_ID","test-client");
  vi.stubEnv("INT004_REDIRECT_URI","https://example.invalid/callback");
  vi.stubEnv("INT004_SESSION_SECRET","a".repeat(48));
  vi.stubEnv("INT004_TOKEN_KEY","b".repeat(48));
  vi.stubEnv("INT004_DB_PASSWORD","fixture-only-not-a-real-password");
});
afterEach(()=>vi.unstubAllEnvs());

describe("INT004 Vercel Preview boundary",()=>{
  it("uses only the verified TEST pooler tenant and enforces TLS verification",async()=>{
    const {testPoolOptions}=await import("./oauth-preview-dev.js");
    const options=testPoolOptions("fixture");
    expect(options).toEqual({
      host:"aws-1-eu-west-3.pooler.supabase.com",port:6543,database:"postgres",
      user:"int004_oauth_login."+project,password:"fixture",ssl:{rejectUnauthorized:true,servername:"aws-1-eu-west-3.pooler.supabase.com",ca:expect.any(String)},
      max:2,connectionTimeoutMillis:3000,idleTimeoutMillis:10000,query_timeout:4000,
    });
    const ca=new X509Certificate(options.ssl.ca);
    expect(ca.ca).toBe(true);
    expect(ca.verify(ca.publicKey)).toBe(true);
    expect(ca.fingerprint256).toBe("80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
  });

  it("loads the real pg driver for discovery without connecting to a database",async()=>{
    const {previewOAuth}=await import("./oauth-preview-dev.js");
    const [server,resource]=await Promise.all([
      previewOAuth(route("int004-server"),"int004-server"),
      previewOAuth(route("int004-resource"),"int004-resource"),
    ]);
    expect(server?.status).toBe(200);
    await expect(server?.json()).resolves.toMatchObject({issuer,authorization_response_iss_parameter_supported:true,code_challenge_methods_supported:["S256"]});
    expect(resource?.status).toBe(200);
    await expect(resource?.json()).resolves.toMatchObject({resource:`${issuer}/mcp`,authorization_servers:[issuer]});
    const mcp=await previewOAuth(route("mcp"),"mcp");
    expect(mcp?.status).toBe(401);
    expect(mcp?.headers.get("WWW-Authenticate")).toContain(`${issuer}/.well-known/oauth-protected-resource/mcp`);
  });

  it.each([
    ["VERCEL_ENV","production"],
    ["VERCEL_GIT_COMMIT_REF","main"],
    ["INT004_TEST_PROJECT_REF","wrong-project"],
    ["INT004_REDIRECT_URI",""],
  ])("fails closed when %s is outside the pilot",async (name,value)=>{
    vi.stubEnv(name,value);
    const {previewOAuth}=await import("./oauth-preview-dev.js");
    expect((await previewOAuth(route("int004-server"),"int004-server"))?.status).toBe(404);
    expect(await previewOAuth(route("mcp"),"mcp")).toBeNull();
  });

  it("rejects an alternate origin before initializing the driver",async()=>{
    const {previewOAuth}=await import("./oauth-preview-dev.js");
    expect((await previewOAuth(route("int004-server","https://alias.vercel.app"),"int004-server"))?.status).toBe(404);
  });
});

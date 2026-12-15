import {generateKeyPairSync, sign} from "node:crypto";
import {describe, expect, it, vi} from "vitest";
import {ciCatalogEnabled, ciCatalogMcp, verifyCiCatalogToken} from "./mcp-ci-oidc-dev.js";
import {previewOAuth} from "./oauth-preview-dev.js";
import {testSupabaseOrigin} from "./oauth-google-dev.js";

const {privateKey, publicKey} = generateKeyPairSync("rsa",{modulusLength:2048});
const now = 1800000000;
const sha = "a".repeat(40);
const repo = "vitvolny26-art/Go-IRL-1.1";
const ref = "refs/heads/dev/int002-mcp-reconcile";
const github = "https://token.actions.githubusercontent.com";
const origin = "https://go-irl-1-1-test.vercel.app";
const claims = {iss:github,aud:origin+"/mcp",repository:repo,repository_id:"1293539616",
 repository_owner_id:"297638619", sub:"repo:"+repo+":ref:"+ref,ref,sha,
 workflow_sha:sha,workflow_ref:repo+"/.github/workflows/int005-mcp-sdk.yml@"+ref,
 event_name:"push",runner_environment:"github-hosted",jti:"test-run",iat:now-5,nbf:now-5,exp:now+295};
const goodEnv = {VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"dev/int002-mcp-reconcile",
 INT004_TEST_PROJECT_REF:"fgajrdwtpvmhgnxhwjqs",VITE_SUPABASE_URL:testSupabaseOrigin,
 VITE_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fake"};
function jwt(changes:Record<string,unknown>={},header:Record<string,unknown>={}) {
 const enc = (obj:unknown)=>Buffer.from(JSON.stringify(obj)).toString("base64url");
 const body = enc({alg:"RS256",kid:"test-key",...header})+"."+enc({...claims,...changes});
 return body+"."+sign("RSA-SHA256",Buffer.from(body),privateKey).toString("base64url");
}
const key = {...publicKey.export({format:"jwk"}),kid:"test-key",use:"sig",alg:"RS256"};
const keys = ()=>vi.fn<typeof fetch>(async()=>Response.json({keys:[key]}));

describe("INT004 CI workload proof",()=>{
 it("verifies the exact signed GitHub workflow, branch, commit and audience",async()=>{
   const fetcher=keys();
   expect(await verifyCiCatalogToken(jwt(),origin,sha,fetcher,now)).toBe(true);
   expect(fetcher).toHaveBeenCalledWith(github+"/.well-known/jwks",expect.objectContaining({redirect:"error"}));
 });
 it("accepts only the same branch in GitHub’s immutable subject format",async()=>{
   const token=jwt({sub:"repo:vitvolny26-art@297638619/Go-IRL-1.1@1293539616:ref:"+ref});
   expect(await verifyCiCatalogToken(token,origin,sha,keys(),now)).toBe(true);
 });
 it.each([
   {aud:"https://another-preview.vercel.app/mcp"},{iss:"https://other.invalid"},{repository_id:"456"},{repository_owner_id:"456"},{repository:"other/repo"},
   {sub:"repo:other/repo:pull_request"},{ref:"refs/heads/main"},{sha:"b".repeat(40)},{workflow_sha:"b".repeat(40)},
   {workflow_ref:repo+"/.github/workflows/other.yml@"+ref},{event_name:"pull_request"},
   {runner_environment:"self-hosted"},{exp:now},{exp:now+3600},{nbf:now+90},{iat:now+90},
 ])("rejects out-of-scope claims without a key request: %j",async changes=>{
   const fetcher=keys();
   expect(await verifyCiCatalogToken(jwt(changes),origin,sha,fetcher,now)).toBe(false);
   expect(fetcher).not.toHaveBeenCalled();
 });
 it("rejects header-directed keys, invalid signatures and unavailable signing keys",async()=>{
   const fetcher=keys();
   expect(await verifyCiCatalogToken(jwt({},{jku:"https://example.invalid"}),origin,sha,fetcher,now)).toBe(false);
   expect(fetcher).not.toHaveBeenCalled();
   const token=jwt();
   expect(await verifyCiCatalogToken(token.slice(0,token.lastIndexOf(".")+1)+"a".repeat(342),origin,sha,fetcher,now)).toBe(false);
   const broken=vi.fn<typeof fetch>(async()=>new Response(null,{status:503}));
   expect(await verifyCiCatalogToken(token,origin,sha,broken,now)).toBe(false);
 });
 it("limits the transport to TEST with its publishable key and rejects no credential",async()=>{
   expect(ciCatalogEnabled(goodEnv)).toBe(true);
   expect(ciCatalogEnabled({...goodEnv,VERCEL_ENV:"production"})).toBe(false);
   expect(ciCatalogEnabled({...goodEnv,VERCEL_GIT_COMMIT_REF:"main"})).toBe(false);
   expect(ciCatalogEnabled({...goodEnv,INT004_TEST_PROJECT_REF:"not-test"})).toBe(false);
   expect(ciCatalogEnabled({...goodEnv,SUPABASE_URL:"https://outside.supabase.co"})).toBe(false);
   expect(ciCatalogEnabled({...goodEnv,SUPABASE_PUBLISHABLE_KEY:"sb_publishable_other"})).toBe(false);
   expect((await ciCatalogMcp(new Request(origin+"/mcp"),origin,goodEnv)).status).toBe(401);
 });
 it("does not fall back to the public handler when a CI-marked request leaves Preview",async()=>{
   vi.stubEnv("VERCEL_ENV","production");
   try {
     const tagged = new Request(origin+"/api/cinema?route=mcp",{headers:{"X-Go-IRL-CI":"1"}});
     expect((await previewOAuth(tagged,"mcp"))?.status).toBe(404);
     expect(await previewOAuth(new Request(origin+"/api/cinema?route=mcp"),"mcp")).toBeNull();
   } finally { vi.unstubAllEnvs(); }
 });
});

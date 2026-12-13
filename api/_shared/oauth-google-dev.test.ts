import {createHash} from "node:crypto";
import {describe,expect,it,vi} from "vitest";
import {createDevDispatcher} from "./oauth-dispatcher-dev.js";
import {googleCallbackPath,testSupabaseOrigin} from "./oauth-google-dev.js";
import {previewConfig} from "./oauth-preview-dev.js";

const issuer="https://int004-dev.vercel.app";
const account={id:"00000000-0000-0000-0000-000000000001",user_key:"existing-test-profile"};
const subject="123456789012345678901";
const redirect="https://client.invalid/callback";
const verifier="v".repeat(43);
const params=new URLSearchParams({client_id:"client",redirect_uri:redirect,response_type:"code",state:"mcp-state",
  scope:"catalog:read",code_challenge_method:"S256",code_challenge:createHash("sha256").update(verifier).digest("base64url")});
const authorize=issuer+"/oauth/authorize?"+params;
const cb=issuer+googleCallbackPath;
const dbAccountLookup="select id,user_key from int004_google_dev.lookup_account($1)";
const sessionAccountLookup="select id,user_key from oauth_dev_accounts where user_key=$1";
const key="sb_publishable_fake-test-key";
function fixture({link=true,identities=[{provider:"google",provider_id:subject,identity_data:{sub:subject}}],duplicate=false}={}){
  let issued=false;
  let pending: {digest:string;user:string;session:string;params:string}|undefined;
  const googleFetch=vi.fn<typeof fetch>(async (url,options)=>{
    if(url===testSupabaseOrigin+"/auth/v1/token?grant_type=pkce"){
      expect(options?.redirect).toBe("error");
      expect(options?.method).toBe("POST");
      expect(JSON.parse(String(options?.body))).toEqual({auth_code:"google-code",code_verifier:expect.stringMatching(/^[\w-]{43}$/)});
      expect(new Headers(options?.headers).get("apikey")).toBe(key);
      if(issued)return new Response(null,{status:400});
      issued=true;
      return Response.json({access_token:"test-access-token"});
    }
    expect(url).toBe(testSupabaseOrigin+"/auth/v1/user");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer test-access-token");
    return Response.json({id:"verified-supabase-test-user",identities});
  });
  const sql=vi.fn(async (query:string,values:string[])=>{
    if(query===dbAccountLookup){expect(values).toEqual([subject]);return {rows:duplicate?[account,account]:link?[account]:[]};}
    if(query===sessionAccountLookup){expect(values).toEqual([account.user_key]);return {rows:[account]};}
    if(query.startsWith("insert into oauth_dev_rate")){expect(values[0]).toBe(account.id);return {rows:[{count:1}]};}
    if(query.startsWith("insert into oauth_dev_consents")){
      expect(values[1]).toBe(account.id);
      pending={digest:values[0],user:values[1],session:values[2],params:values[3]};
      return {rows:[]};
    }
    if(query.startsWith("update oauth_dev_consents")&&pending&&values[0]===pending.digest&&values[1]===pending.user&&values[2]===pending.session){
      const params=pending.params;pending=undefined;return {rows:[{params}]};
    }
    if(query.startsWith("update oauth_dev_consents"))return {rows:[]};
    if(query.startsWith("insert into oauth_dev_codes")){expect(values[1]).toBe(account.id);return {rows:[]};}
    throw Error("Unexpected SQL: "+query);
  });
  const app=createDevDispatcher({environment:"development",issuer,sessionSecret:"test-secret-".repeat(4),
    tokenKey:Buffer.alloc(32,9),redirects:{client:[redirect]},pool:{query:sql},googlePublicKey:key,googleFetcher:googleFetch});
  const get=(url:string,cookie?:string)=>app(new Request(url,{headers:cookie?{cookie}:undefined}));
  const startLogin=async()=>{
    const r=await get(authorize);
    expect(r.status).toBe(303);
    const start=await get(r.headers.get("location")!);
    expect(start.status).toBe(303);
    const loc=new URL(start.headers.get("location")!);
    expect(loc.origin+loc.pathname).toBe(testSupabaseOrigin+"/auth/v1/authorize");
    expect(loc.searchParams.get("provider")).toBe("google");
    expect(loc.searchParams.get("redirect_to")).toBe(cb);
    expect(loc.searchParams.get("code_challenge_method")).toBe("s256");
    expect(loc.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    return start.headers.get("set-cookie")!.split(";")[0];
  };
  return {sql,googleFetch,get,startLogin,app};
}
describe("INT004 Google login for a linked TEST profile",()=>{
  it("verifies Supabase proof, signs only the existing account and still requires explicit MCP consent",async()=>{
    const {get,startLogin,sql,googleFetch}=fixture();
    const flow=await startLogin();
    const result=await get(cb+"?code=google-code",flow);
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe(authorize);
    const cookies=result.headers.getSetCookie();
    expect(cookies[0]).toContain("Max-Age=0");
    expect(cookies[1]).toContain("HttpOnly; Secure; SameSite=Lax");
    const session=cookies[1].split(";")[0];
    const page=await get(authorize,session);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Разрешить чтение");
    expect((await get(issuer+"/mcp",session)).status).toBe(401);
    expect(googleFetch).toHaveBeenCalledTimes(2);
    expect(sql.mock.calls.some(([q])=>q.includes("oauth_dev_codes"))).toBe(false);
  });
  it.each(["approve","deny"])("returns the discovered issuer after explicit %s",async decision=>{
    const {app,get,startLogin,sql}=fixture();
    const login=await get(cb+"?code=google-code",await startLogin());
    const session=login.headers.getSetCookie()[1].split(";")[0];
    const page=await get(authorize,session);
    const csrf=(await page.text()).match(/name="csrf" value="([\w-]{43})"/)![1];
    const send=(site:string)=>app(new Request(issuer+"/oauth/consent",{
      method:"POST",headers:{origin:site,cookie:session},body:new URLSearchParams({csrf,decision}),
    }));
    expect((await send("https://unregistered.invalid")).headers.get("location")).toBeNull();
    const result=await send(issuer);
    expect(result.status).toBe(303);
    const url=new URL(result.headers.get("location")!);
    expect(url.origin+url.pathname).toBe(redirect);
    expect(url.searchParams.get("iss")).toBe(issuer);
    expect(url.searchParams.get("state")).toBe("mcp-state");
    expect(url.searchParams.has("code")).toBe(decision==="approve");
    expect(url.searchParams.get("error")).toBe(decision==="deny"?"access_denied":null);
    expect(sql.mock.calls.some(([q])=>q.includes("oauth_dev_codes"))).toBe(decision==="approve");
    expect((await send(issuer)).headers.get("location")).toBeNull();
  });
  it.each([{link:false},{duplicate:true}])("does not issue a session without exactly one active canonical link: %j",async opt=>{
    const {get,startLogin,sql}=fixture(opt);
    const result=await get(cb+"?code=google-code",await startLogin());
    expect(result.status).toBe(403);
    expect(result.headers.get("set-cookie")).not.toContain("__Host-goirl-dev=");
    expect(await result.text()).toContain("Новый профиль не создан");
    expect(sql.mock.calls).toEqual([[dbAccountLookup,[subject]]]);
  });
  it.each([["ENETUNREACH","ENETUNREACH"],["fixture-private-code","unknown"]])(
    "reports only an allowlisted database failure code: %s",async(code,reported)=>{
      const {get,startLogin,sql}=fixture();
      const log=vi.spyOn(console,"warn").mockImplementation(()=>{});
      try{
        sql.mockRejectedValueOnce(Object.assign(new Error("fixture-private-value"),{code}));
        const result=await get(cb+"?code=google-code",await startLogin());
        expect(result.status).toBe(503);
        expect(result.headers.get("set-cookie")).not.toContain("__Host-goirl-dev=");
        expect(log.mock.calls).toEqual([["[INT004] Google TEST callback failure","lookup",reported]]);
        expect(await result.text()).not.toContain("fixture-private-value");
      } finally {log.mockRestore();}
    }
  );
  it("ignores unverified email claims and rejects a conflicting Google subject",async()=>{
    const {get,startLogin,sql}=fixture({identities:[{provider:"google",provider_id:subject,identity_data:{sub:"987654321"}}]});
    expect((await get(cb+"?code=google-code",await startLogin())).status).toBe(401);
    expect(sql).not.toHaveBeenCalled();
  });
  it("rejects foreign redirects, duplicated params, missing or tampered flow and code replay",async()=>{
    const {get,startLogin,googleFetch}=fixture();
    expect((await get(authorize+"&state=extra")).status).toBe(400);
    expect((await get(authorize.replace(encodeURIComponent(redirect),encodeURIComponent("https://evil.invalid/")))).status).toBe(400);
    expect((await get(cb+"?code=google-code")).status).toBe(401);
    const cookie=await startLogin();
    expect((await get(cb+"?code=google-code",cookie+"x")).status).toBe(401);
    expect((await get(cb+"?code=google-code&code=duplicate",cookie)).status).toBe(401);
    expect(googleFetch).not.toHaveBeenCalled();
    expect((await get(cb+"?code=google-code",cookie)).status).toBe(303);
    expect((await get(cb+"?code=google-code",cookie)).status).toBe(401);
  });
  it("cannot enable Google login on production, other branches or a non-TEST auth host",()=>{
    const env={VERCEL_ENV:"preview",VERCEL_GIT_COMMIT_REF:"dev/int002-mcp-reconcile",
      VERCEL_URL:"int004-dev.vercel.app",INT004_TEST_PROJECT_REF:"fgajrdwtpvmhgnxhwjqs",
      INT004_CLIENT_ID:"client",INT004_REDIRECT_URI:redirect,INT004_DB_PASSWORD:"test",
      INT004_SESSION_SECRET:"s".repeat(32),INT004_TOKEN_KEY:"t".repeat(32),
      INT004_GOOGLE_LOGIN:"true",VITE_SUPABASE_URL:testSupabaseOrigin,VITE_SUPABASE_PUBLISHABLE_KEY:key};
    expect(previewConfig(env)?.googlePublicKey).toBe(key);
    expect(previewConfig({...env,VERCEL_ENV:"production"})).toBeNull();
    expect(previewConfig({...env,VERCEL_GIT_COMMIT_REF:"main"})).toBeNull();
    expect(previewConfig({...env,VITE_SUPABASE_URL:"https://other.invalid"})?.googlePublicKey).toBeUndefined();
    expect(previewConfig({...env,INT004_GOOGLE_LOGIN:"false"})?.googlePublicKey).toBeUndefined();
  });
});

import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { handleAdminSession } from "../../api/admin/session.js";

const pools = vi.hoisted(() => ({opened:vi.fn(() => { throw Error("database may not be opened"); })}));
vi.mock("pg",() => ({Pool:pools.opened}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const owner = "fixture-owner";
const jwtSecret = "synthetic-only";
const sign = () => {
  const part = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const prefix=part({alg:"HS256",typ:"JWT"})+"."+part({aud:"authenticated",iss:"go-irl-supabase-edge",
    role:"authenticated",sub:"fixture",exp:Math.floor(Date.now()/1000)+60,go_irl_role:"admin",go_irl_user_key:owner});
  return prefix+"."+createHmac("sha256",jwtSecret).update(prefix).digest("base64url");
};

test("Production-shaped release does not access MASTER001 storage when the pilot flag is absent",async()=>{
  for (const [k,v] of Object.entries({
    VERCEL:"1", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production",
    GO_IRL_ADMIN_USER_KEYS:owner, GO_IRL_JWT_SECRET:jwtSecret,
    SUPABASE_URL:"https://tygfsvjkznypilfyyvdc.supabase.co",
  })) vi.stubEnv(k,v);
  vi.stubEnv("MASTER001_CABINET_ENABLED",undefined);
  const localRoleLookup=vi.fn(async (url:string)=>{
    expect(url).toBe("https://tygfsvjkznypilfyyvdc.supabase.co/rest/v1/user_roles?select=role&user_key=eq.fixture-owner&limit=1");
    return Response.json([{role:"admin"}]);
  });
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fixture-not-a-credential");
  vi.stubGlobal("fetch",localRoleLookup);
  for (const action of ["master001_review_status","master001_review_draft","session"]) {
    const response=await handleAdminSession(new Request("https://go-irl.fun/api/admin/session",{
      method:"POST",headers:{authorization:"Bearer "+sign(),"content-type":"application/json"},
      body:JSON.stringify(action==="master001_review_draft"?{action,sourceKey:"master:77"}:{action}),
    }));
    expect(response.status).toBe(action==="session"?200:404);
    expect(response.headers.get("cache-control")).toContain("no-store");
    if (action==="session") await expect(response.json()).resolves.toEqual({authorized:true,user:{role:"admin"}});
    else await expect(response.json()).resolves.toEqual({error:"not_found"});
  }
  expect(localRoleLookup).toHaveBeenCalledTimes(3);
  expect(pools.opened).not.toHaveBeenCalled();
});

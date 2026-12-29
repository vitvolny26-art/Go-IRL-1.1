import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleBeautyContactPublication } from "./beauty-contact-publication";

const jwtSecret = "synthetic-contact-jwt-signing-secret";
const mint = () => {
  const now = Math.floor(Date.now()/1000);
  const header = Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url");
  const claims = Buffer.from(JSON.stringify({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:"d1510c43-9ca4-4c12-96bd-cfdf99f594d5",go_irl_user_key:"google:synthetic-owner",iat:now-1,exp:now+300})).toString("base64url");
  return header+"."+claims+"."+createHmac("sha256",jwtSecret).update(header+"."+claims).digest("base64url");
};
const profileId = "d1510c43-9ca4-4c12-96bd-cfdf99f594d5";
const foreignId = "a1510c43-9ca4-4c12-96bd-cfdf99f594d5";
const contacts = [{ channel: "telegram", href: "https://t.me/samplemaster" }];
const state = vi.hoisted(() => ({
  profile: "d1510c43-9ca4-4c12-96bd-cfdf99f594d5",
  rpcError: false,
  requests: [] as Array<{ method: string; url: string; authorization: string; body: string | null }>,
  stored: [] as typeof contacts,
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _key: string, options?: { accessToken?: () => Promise<string>; global?: { headers?: { authorization?: string } } }) => ({
    rpc: vi.fn(async (name: string) => {
      if (name !== "get_my_beauty_profile_v3" || !options?.accessToken || options.global?.headers?.authorization !== "Bearer " + await options.accessToken()) throw new Error("owner_scope_missing");
      return state.rpcError ? { data: null, error: new Error("rpc_unavailable") } : { data: { profile_id: state.profile }, error: null };
    }),
  }),
}));
vi.mock("./env.js", () => ({
  readEnv: (name: string) => name === "SUPABASE_URL" ? "https://synthetic.supabase.invalid" : name === "SUPABASE_PUBLISHABLE_KEY" ? "synthetic-anon" : undefined,
  requireEnv: (name: string) => ({
    GO_IRL_JWT_SECRET: "synthetic-contact-jwt-signing-secret",
    MASTERS_PUBLIC_CONTACTS_STORE_URL: JSON.stringify({ GET: "https://synthetic-store.invalid/get-contacts", PUT: "https://synthetic-store.invalid/put-contacts" }),
    MASTERS_PUBLIC_CONTACTS_STORE_SECRET: "synthetic-test-secret-with-at-least-32-chars",
  } as Record<string, string>)[name],
}));
import { productionBeautyContactDependencies } from "./beauty-contact-production";
const url = (id = profileId) => `https://synthetic-app.invalid/api/masters-contacts?profileId=${id}`;
const put = (id = profileId, token = mint()) => new Request(url(id), {
  method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(contacts),
});
beforeEach(() => {
  state.profile = profileId;
  state.rpcError = false;
  state.requests.length = 0;
  state.stored = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit) => {
    const method = init.method || "GET";
    const headers = init.headers as Record<string, string>;
    state.requests.push({ method, url: input, authorization: headers.authorization, body: typeof init.body === "string" ? init.body : null });
    if (method === "PUT") state.stored = JSON.parse(init.body as string).contacts;
    return new Response(JSON.stringify({ contacts: state.stored }), { status: 200 });
  }));
});
describe("MASTERS synthetic JWT ownership to HTTPS store boundary", () => {
  it("publishes only for the authenticated owner, then public GET returns snapshot", async () => {
    const deps = productionBeautyContactDependencies();
    expect((await handleBeautyContactPublication(put(), deps)).status).toBe(200);
    expect(state.requests[0].method).toBe("PUT");
    expect(state.requests[0].url).toBe(`https://synthetic-store.invalid/put-contacts/${profileId}`);
    expect(state.requests[0].authorization).toMatch(/^Bearer synthetic-test-secret/);
    const response = await handleBeautyContactPublication(new Request(url()), deps);
    expect(response.status).toBe(200);
    expect((await response.json()).contacts).toEqual(contacts);
    expect(state.requests[1].method).toBe("GET");
    expect(state.requests[1].url).toBe(`https://synthetic-store.invalid/get-contacts/${profileId}`);
  });
  it("rejects foreign profile before writing", async () => {
    const response = await handleBeautyContactPublication(put(foreignId), productionBeautyContactDependencies());
    expect(response.status).toBe(403);
    expect(state.requests).toHaveLength(0);
  });
  it("rejects missing bearer token before writing", async () => {
    const request = new Request(url(), { method: "PUT", body: JSON.stringify(contacts) });
    expect((await handleBeautyContactPublication(request, productionBeautyContactDependencies())).status).toBe(401);
    expect(state.requests).toHaveLength(0);
  });
  it("rejects invalid JWT before writing", async () => {
    expect((await handleBeautyContactPublication(put(profileId, "invalid-jwt"), productionBeautyContactDependencies())).status).toBe(401);
    expect(state.requests).toHaveLength(0);
  });
  it("fails closed when the gateway replies 200 without a valid contact snapshot", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 200 })));
    expect((await handleBeautyContactPublication(put(), productionBeautyContactDependencies())).status).toBe(503);
  });
  it("fails closed when gateway PUT does not read back the requested contacts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ contacts: [] }), { status: 200 })));
    expect((await handleBeautyContactPublication(put(), productionBeautyContactDependencies())).status).toBe(503);
  });
  it("fails closed on owner RPC failure", async () => {
    state.rpcError = true;
    expect((await handleBeautyContactPublication(put(), productionBeautyContactDependencies())).status).toBe(503);
    expect(state.requests).toHaveLength(0);
  });
});

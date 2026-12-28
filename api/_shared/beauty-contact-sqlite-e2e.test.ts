import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { handleBeautyContactPublication } from "./beauty-contact-publication";

const profileId = "d1510c43-9ca4-4c12-96bd-cfdf99f594d5";
const foreignId = "a1510c43-9ca4-4c12-96bd-cfdf99f594d5";
const secret = "synthetic-store-secret-at-least-thirty-two";
const contacts = [{ channel: "telegram", href: "https://t.me/synthetic_master" }];
const state = vi.hoisted(() => ({ profileId: "d1510c43-9ca4-4c12-96bd-cfdf99f594d5", invalidJwt: false, rpcFailure: false }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _key: string, options?: { global?: { headers?: { authorization?: string } } }) => ({
    auth: { getUser: async (token: string) => ({
      data: { user: token === "synthetic-owner-jwt" && !state.invalidJwt ? { id: "synthetic-owner" } : null },
      error: token === "synthetic-owner-jwt" && !state.invalidJwt ? null : new Error("invalid_jwt"),
    }) },
    rpc: async (name: string) => {
      if (name !== "get_my_beauty_profile_v3" || options?.global?.headers?.authorization !== "Bearer synthetic-owner-jwt")
        return { data: null, error: new Error("wrong_owner_scope") };
      return state.rpcFailure ? { data: null, error: new Error("rpc_failure") } : { data: { profile_id: state.profileId }, error: null };
    },
  }),
}));
vi.mock("./env.js", () => ({
  readEnv: (name: string) => name === "SUPABASE_URL" ? "https://synthetic.supabase.invalid" : name === "SUPABASE_PUBLISHABLE_KEY" ? "synthetic-anon" : undefined,
  requireEnv: (name: string) => ({
    MASTERS_PUBLIC_CONTACTS_STORE_URL: "https://synthetic-store.invalid/contacts",
    MASTERS_PUBLIC_CONTACTS_STORE_SECRET: "synthetic-store-secret-at-least-thirty-two",
  } as Record<string, string>)[name],
}));
import { productionBeautyContactDependencies } from "./beauty-contact-production";
const endpoint = (id = profileId) => `https://synthetic-app.invalid/api/masters-contacts?profileId=${id}`;
const put = (id = profileId, token = "synthetic-owner-jwt") => new Request(endpoint(id), {
  method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(contacts),
});
let server: ChildProcess;
let directory: string;
let port: number;
const originalFetch = globalThis.fetch;
beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), "masters-e2e-"));
  port = await new Promise<number>((resolve, reject) => {
    const listener = createServer();
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const address = listener.address();
      if (!address || typeof address === "string") return reject(new Error("port_unavailable"));
      const chosen = address.port;
      listener.close(() => resolve(chosen));
    });
  });
  server = spawn("python3", ["-u", "ops/masters-contacts/store.py"], {
    cwd: process.cwd(), stdio: "ignore",
    env: { ...process.env, MASTERS_PUBLIC_CONTACTS_STORE_SECRET: secret,
      MASTERS_PUBLIC_CONTACTS_DB: join(directory, "synthetic.sqlite"),
      MASTERS_PUBLIC_CONTACTS_PORT: String(port) },
  });
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error("python_store_exited");
    try {
      const response = await originalFetch(`http://127.0.0.1:${port}/${profileId}`, {
        headers: { authorization: `Bearer ${secret}` },
      });
      if (response.ok) { ready = true; break; }
    } catch { /* wait for loopback startup */ }
    await sleep(100);
  }
  if (!ready) throw new Error("python_store_not_ready");
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    const requested = new URL(input);
    if (requested.origin !== "https://synthetic-store.invalid" || !requested.pathname.startsWith("/contacts/"))
      throw new Error("unexpected_outbound_request");
    return originalFetch(`http://127.0.0.1:${port}${requested.pathname.slice("/contacts".length)}`, init);
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  if (server && server.exitCode === null) server.kill();
  if (directory) rmSync(directory, { recursive: true, force: true });
});
describe("MASTERS unified synthetic JWT RPC API to real loopback SQLite HTTP", () => {
  it("owner publishes and public GET reads real SQLite snapshot", async () => {
    const deps = productionBeautyContactDependencies();
    expect((await handleBeautyContactPublication(put(), deps)).status).toBe(200);
    const response = await handleBeautyContactPublication(new Request(endpoint()), deps);
    expect(response.status).toBe(200);
    expect((await response.json()).contacts).toEqual(contacts);
  });
  it("foreign owner cannot modify real SQLite", async () => {
    const deps = productionBeautyContactDependencies();
    expect((await handleBeautyContactPublication(put(foreignId), deps)).status).toBe(403);
    const response = await handleBeautyContactPublication(new Request(endpoint()), deps);
    expect((await response.json()).contacts).toEqual(contacts);
  });
  it("invalid JWT and failed RPC do not modify real SQLite", async () => {
    const deps = productionBeautyContactDependencies();
    state.invalidJwt = true;
    expect((await handleBeautyContactPublication(put(), deps)).status).toBe(401);
    state.invalidJwt = false;
    state.rpcFailure = true;
    expect((await handleBeautyContactPublication(put(), deps)).status).toBe(503);
    state.rpcFailure = false;
    const response = await handleBeautyContactPublication(new Request(endpoint()), deps);
    expect((await response.json()).contacts).toEqual(contacts);
  });
});

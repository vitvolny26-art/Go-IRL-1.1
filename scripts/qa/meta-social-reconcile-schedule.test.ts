import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { runProductionMetaSocialRelay } from "../../api/_shared/meta-social-relay.js";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const reconcileCalls = ["int009_social_008_reconcile_master", "int009_social_017_reconcile_prepared"];

describe("Master post reconcile schedule", () => {
  const tables: string[] = [];
  const rpc = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    tables.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("META_PILOT_EXPIRY_ENABLED", "true");
    vi.stubEnv("SUPABASE_URL", "https://invalid.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "not-a-real-key");
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no external calls"); }));
    rpc.mockResolvedValue({ data: [], error: null });
    const emptyQuery: unknown = new Proxy({}, {
      get: (_, key) => key === "then"
        ? (done: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(done)
        : () => emptyQuery,
    });
    const db = { rpc, from: (table: string) => { tables.push(table); return emptyQuery; } };
    vi.mocked(createClient).mockReturnValue(db as unknown as ReturnType<typeof createClient>);
  });

  afterEach(() => {
    expect(fetch).not.toHaveBeenCalled();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const reconciledAt = async (time: string) => {
    vi.setSystemTime(new Date(time));
    await runProductionMetaSocialRelay();
    return rpc.mock.calls.map(([name]) => String(name)).filter((name) => reconcileCalls.includes(name));
  };

  it("rechecks master posts in the first run of the hour", async () => {
    expect(await reconciledAt("2026-12-30T20:00:04Z")).toEqual(reconcileCalls);
  });

  it.each(["15", "30", "45"])("skips the recheck at :%s and still handles the queue", async (minute) => {
    expect(await reconciledAt(`2026-12-30T20:${minute}:04Z`)).toEqual([]);
    expect(tables.length).toBeGreaterThanOrEqual(4);
  });

  it("stops when the recheck is refused", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    await expect(reconciledAt("2026-12-30T20:00:04Z")).rejects.toThrow("meta_relay_master_reconcile_failed");
  });
});

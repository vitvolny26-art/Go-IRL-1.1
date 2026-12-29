import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleReminderRun } from "../../api/reminders/run.js";
import { runProductionMetaPending } from "../../api/_shared/meta-omnichannel-pending.js";
import { runProductionMetaSocialRelay } from "../../api/_shared/meta-social-relay.js";
import { runReminderWorker } from "../../src/reminders/worker.js";
import { runEventNotificationWorker } from "../../src/notifications/worker.js";
vi.mock("../../api/_shared/meta-omnichannel-pending.js", () => ({ runProductionMetaPending: vi.fn() }));
vi.mock("../../api/_shared/meta-social-relay.js", () => ({ runProductionMetaSocialRelay: vi.fn() }));
vi.mock("../../src/reminders/worker.js", () => ({ runReminderWorker: vi.fn() }));
vi.mock("../../src/notifications/worker.js", () => ({ runEventNotificationWorker: vi.fn() }));
const token = "test".repeat(10);
const request = (method = "POST", auth = token) => new Request("https://go-irl.fun/api/reminders/run?mode=meta-maintenance-only", { method, headers: { authorization: "Bearer " + auth } });
describe("Meta maintenance isolation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(runProductionMetaPending).mockResolvedValue({ pending: 0, published: 0, review: 0, skipped: 0 });
    vi.mocked(runProductionMetaSocialRelay).mockResolvedValue({ results: [], expiry: [], genericResults: [], masterLaunch: { status: "empty" } } as Awaited<ReturnType<typeof runProductionMetaSocialRelay>>);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("META_PILOT_EXPIRY_ENABLED", "true");
    vi.stubEnv("REMINDER_WORKER_SECRET", token);
    vi.stubEnv("REMINDER_WORKER_ENABLED", "false");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    expect(runReminderWorker).not.toHaveBeenCalled();
    expect(runEventNotificationWorker).not.toHaveBeenCalled();
  });
  it("authenticates HEAD and POST", async () => {
    for (const method of ["HEAD", "POST"]) expect((await handleReminderRun(request(method, "wrong"))).status).toBe(401);
    expect(runProductionMetaPending).not.toHaveBeenCalled();
    expect(runProductionMetaSocialRelay).not.toHaveBeenCalled();
  });
  it("probes without side effects and rejects GET", async () => {
    const res = await handleReminderRun(request("HEAD"));
    expect(res.status).toBe(204);
    expect(res.headers.get("x-go-irl-meta-maintenance-version")).toBe("1");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await handleReminderRun(request("GET"))).status).toBe(405);
    expect(runProductionMetaPending).not.toHaveBeenCalled();
    expect(runProductionMetaSocialRelay).not.toHaveBeenCalled();
  });
  it("fails closed when disabled or outside production", async () => {
    vi.stubEnv("META_PILOT_EXPIRY_ENABLED", "false");
    expect((await handleReminderRun(request())).status).toBe(503);
    vi.stubEnv("META_PILOT_EXPIRY_ENABLED", "true");
    vi.stubEnv("VERCEL_ENV", "development");
    expect((await handleReminderRun(request())).status).toBe(503);
    expect(runProductionMetaPending).not.toHaveBeenCalled();
    expect(runProductionMetaSocialRelay).not.toHaveBeenCalled();
  });
  it("runs both scheduled stages without a target", async () => {
    expect((await handleReminderRun(request())).status).toBe(200);
    expect(runProductionMetaPending).toHaveBeenCalledExactlyOnceWith();
    expect(runProductionMetaSocialRelay).toHaveBeenCalledExactlyOnceWith();
  });
  it("continues relay after pending failure", async () => {
    vi.mocked(runProductionMetaPending).mockRejectedValueOnce(new Error("synthetic"));
    const res = await handleReminderRun(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ metaPending: { error: "meta_pending_failed" } });
    expect(runProductionMetaSocialRelay).toHaveBeenCalledExactlyOnceWith();
  });
  it.each([{ generic: "migration_pending" }, { masterLaunch: { status: "deferred" } }, { masterLaunch: { status: "migration_pending" } }])("reports incomplete relay result %j", async (partial) => {
    vi.mocked(runProductionMetaSocialRelay).mockResolvedValueOnce({ results: [], expiry: [], genericResults: [], ...partial } as Awaited<ReturnType<typeof runProductionMetaSocialRelay>>);
    const res = await handleReminderRun(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ metaSocialRelay: partial });
    expect(runProductionMetaPending).toHaveBeenCalledExactlyOnceWith();
    expect(runProductionMetaSocialRelay).toHaveBeenCalledExactlyOnceWith();
  });
  it("reports relay failure", async () => {
    vi.mocked(runProductionMetaSocialRelay).mockRejectedValueOnce(new Error("synthetic"));
    const res = await handleReminderRun(request());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ metaSocialRelay: { error: "meta_social_relay_failed" } });
    expect(runProductionMetaPending).toHaveBeenCalledExactlyOnceWith();
  });
});

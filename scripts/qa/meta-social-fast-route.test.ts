import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleReminderRun } from "../../api/reminders/run.js";
import { runProductionMetaSocialRelay } from "../../api/_shared/meta-social-relay.js";
import { runReminderWorker } from "../../src/reminders/worker.js";
import { runEventNotificationWorker } from "../../src/notifications/worker.js";
vi.mock("../../api/_shared/meta-social-relay.js",async importOriginal=>({
 ...(await importOriginal<typeof import("../../api/_shared/meta-social-relay.js")>()),
 runProductionMetaSocialRelay:vi.fn(),
}));
vi.mock("../../src/reminders/worker.js",()=>({runReminderWorker:vi.fn()}));
vi.mock("../../src/notifications/worker.js",()=>({runEventNotificationWorker:vi.fn()}));

const token="test".repeat(10);
const target={eventId:"3b172dd9-d5e2-4328-86a4-d4107a6359fc",revision:"social-003-review-123456",reviewKey:"s0review-999"};
const request=(method="POST",auth=token,body:unknown=target)=>new Request("https://go-irl.fun/api/reminders/run?mode=meta-social-relay",{method,headers:{authorization:"Bearer "+auth,"content-type":"application/json"},...(["GET","HEAD"].includes(method)?{}:{body:JSON.stringify(body)})});
describe("authenticated narrow meta-social-relay mode",()=>{
 beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("VERCEL_ENV","production");vi.stubEnv("META_PILOT_EXPIRY_ENABLED","true");vi.stubEnv("REMINDER_WORKER_SECRET",token);});
 afterEach(()=>{vi.unstubAllEnvs();expect(runReminderWorker).not.toHaveBeenCalled();expect(runEventNotificationWorker).not.toHaveBeenCalled();});
 it("invokes the exact relay alone, regardless of broad worker flag",async()=>{
  vi.stubEnv("REMINDER_WORKER_ENABLED","false");
  vi.mocked(runProductionMetaSocialRelay).mockResolvedValue({fast:true,...target,state:"continue",published:1,retryAfterSeconds:0});
  const res=await handleReminderRun(request());
  expect(res.status).toBe(200);expect(await res.json()).toMatchObject({fast:true,...target,published:1});
  expect(runProductionMetaSocialRelay).toHaveBeenCalledExactlyOnceWith(target);
 });
 it("blocks unauthorized, GET, malformed and disabled requests without external actions",async()=>{
  expect((await handleReminderRun(request("POST","wrong"))).status).toBe(401);
  expect((await handleReminderRun(request("GET"))).status).toBe(405);
  expect((await handleReminderRun(request("HEAD","wrong"))).status).toBe(401);
  const probe=await handleReminderRun(request("HEAD"));expect(probe.status).toBe(204);
  expect(probe.headers.get("x-go-irl-meta-relay-version")).toBe("1");
  for(const body of [{...target,other:true},{...target,revision:"legacy"},null,{...target,reviewKey:"x"}])expect((await handleReminderRun(request("POST",token,body))).status).toBe(400);
  vi.stubEnv("META_PILOT_EXPIRY_ENABLED","false");expect((await handleReminderRun(request())).status).toBe(503);
  expect(runProductionMetaSocialRelay).not.toHaveBeenCalled();
 });
 it("does not fall through or make a second call on foreign ledger scope or transient failure",async()=>{
  vi.mocked(runProductionMetaSocialRelay).mockRejectedValueOnce(new Error("meta_relay_fast_scope_invalid")).mockRejectedValueOnce(new Error("network"));
  expect((await handleReminderRun(request())).status).toBe(409);
  expect((await handleReminderRun(request())).status).toBe(503);
  expect(runProductionMetaSocialRelay).toHaveBeenCalledTimes(2);
 });
});

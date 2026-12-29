import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { handleReminderRun } from "../reminders/run.js";
const token="fixture-reminder-worker-secret-not-a-real-credential";
const paths=["/api/meta/expiry-run","/api/reminders/run?mode=meta-expiry-run-v1"];
afterEach(()=>vi.unstubAllEnvs());
describe("SOCIAL022 legacy expiry route consolidation",()=>{
 it("uses a single existing worker function with backward-compatible rewrite",()=>{
  const config=JSON.parse(readFileSync("vercel.json","utf8"));
  expect(config.rewrites.find((x:{source:string})=>x.source==="/api/meta/expiry-run")).toEqual({source:"/api/meta/expiry-run",destination:"/api/reminders/run?mode=meta-expiry-run-v1"});
  expect(existsSync("api/meta/expiry-run.ts")).toBe(false);
 });
 it.each(paths)("preserves method guard at %s",async path=>{
  const r=await handleReminderRun(new Request("https://fixture.invalid"+path,{method:"HEAD"}));
  expect(r.status).toBe(405);expect(r.headers.get("allow")).toBe("GET, POST");
 });
 it.each(paths)("preserves auth guard at %s",async path=>{
  vi.stubEnv("REMINDER_WORKER_SECRET",token);vi.stubEnv("VERCEL_ENV","production");
  const r=await handleReminderRun(new Request("https://fixture.invalid"+path,{method:"POST"}));
  expect(r.status).toBe(401);expect(await r.json()).toEqual({error:"unauthorized"});
 });
 it.each(paths)("preserves nonproduction disable and no writes at %s",async path=>{
  vi.stubEnv("REMINDER_WORKER_SECRET",token);vi.stubEnv("VERCEL_ENV","preview");
  const r=await handleReminderRun(new Request("https://fixture.invalid"+path,{headers:{authorization:"Bearer "+token}}));
  expect(r.status).toBe(200);expect(await r.json()).toEqual({disabled:true,reason:"not_production"});
 });
});

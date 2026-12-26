import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { RELAY_ORDER, runProductionMetaSocialRelay } from "../../api/_shared/meta-social-relay.js";
vi.mock("@supabase/supabase-js",()=>({createClient:vi.fn()}));

const target={eventId:"3b172dd9-d5e2-4328-86a4-d4107a6359fc",revision:"social-003-review-123456",reviewKey:"s0review-999"};
const expiresAt="2027-03-21T23:00:00Z";
const manifest={reviewKey:target.reviewKey,locale:"cs",caption:"Volejbal\n\nhttps://go-irl.fun/e/"+target.eventId,sourceUpdatedAt:"2026-12-25T12:00:00Z",approvedAt:"2026-12-25T13:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64)};
const packet=()=>RELAY_ORDER.map((placement,i)=>({event_id:target.eventId,revision:target.revision,placement,status:"published",event_expires_at:expiresAt,expires_at:expiresAt,provider_id:String(123450+i),upload_id:String(123470+i),created_at:"2026-12-25T13:00:00Z",updated_at:"2026-12-25T13:01:00Z",approval_manifest:{...manifest}}));

describe("Production fast mode exact query boundary",()=>{
 const queries:Array<{table:string;filters:Record<string,unknown>}>=[];
 let rows=packet();
 beforeEach(()=>{
  vi.resetAllMocks();queries.length=0;rows=packet();
  vi.stubEnv("VERCEL_ENV","production");vi.stubEnv("META_PILOT_EXPIRY_ENABLED","true");
  vi.stubEnv("SUPABASE_URL","https://invalid.example");vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","not-a-real-key");
  vi.stubGlobal("fetch",vi.fn(()=>{throw new Error("no external calls");}));
  const db={from:(table:string)=>{
   const q={table,filters:{} as Record<string,unknown>};queries.push(q);
   return {select:()=>{
    const select={eq:(column:string,value:unknown)=>{q.filters[column]=value;return select;},
    then:(fn:(v:unknown)=>unknown)=>Promise.resolve({data:structuredClone(rows),error:null}).then(fn)};
    return select;
   }};
  }};
  vi.mocked(createClient).mockReturnValue(db as unknown as ReturnType<typeof createClient>);
 });
 afterEach(()=>{expect(fetch).not.toHaveBeenCalled();vi.unstubAllGlobals();vi.unstubAllEnvs();});
 it("reads only the requested approved ledger group; no legacy, due, expiry, reminder or other candidate queries",async()=>{
  expect(await runProductionMetaSocialRelay(target)).toMatchObject({fast:true,...target,state:"terminal",published:4});
  expect(queries.length).toBe(3);
  expect(queries.every(q=>q.table==="int009_meta_social_relay"&&JSON.stringify(q.filters)===JSON.stringify({event_id:target.eventId,revision:target.revision}))).toBe(true);
 });
 it("fails closed on absent, wrong-review and foreign rows before transport",async()=>{
  rows=[];await expect(runProductionMetaSocialRelay(target)).rejects.toThrow("meta_relay_fast_scope_invalid");
  rows=packet();rows[0].approval_manifest.reviewKey="s0review-1";await expect(runProductionMetaSocialRelay(target)).rejects.toThrow("meta_relay_fast_scope_invalid");
  rows=packet();rows[0].event_id="b3a3b97d-4597-4c7c-b50c-38277ebf85c5";await expect(runProductionMetaSocialRelay(target)).rejects.toThrow("meta_relay_fast_scope_invalid");
  expect(queries.length).toBe(3);
 });
});

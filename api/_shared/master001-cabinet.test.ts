import { rootCertificates } from "node:tls";
import { expect,test,vi } from "vitest";
import { createMaster001CabinetHandler,loadMaster001CabinetConfig,master001CabinetRead,master001CabinetStatus } from "./master001-cabinet.js";
import { master001Draft } from "../../src/admin/master001CabinetClient.js";

const owner={ok:true,userKey:"fixture-owner",role:"admin",subject:"fixture-subject"} as const;
const env={
  MASTER001_CABINET_ENABLED:"1", VERCEL:"1", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production",
  SUPABASE_URL:"https://tygfsvjkznypilfyyvdc.supabase.co", MASTER001_OWNER_USER_KEY:owner.userKey,
  MASTER001_PILOT_STARTS_AT:"2026-12-15T10:00:00Z", MASTER001_PILOT_ENDS_AT:"2026-12-15T10:30:00Z",
  MASTER001_DRAFT_HASH_KEY:"a".repeat(64), MASTER001_BOT_SCOPE:"fixture-bot",
  MASTER001_DB_HOST:"aws-0-eu-west-3.pooler.supabase.com", MASTER001_DB_PASSWORD:"fixture-password",
  MASTER001_DB_CA:"",
};
const now=Date.parse("2026-12-15T10:05:00Z");

test("Production config fails closed for Preview, missing CA, wrong host, wrong Supabase and expiry",()=>{
  for (const changes of [{},{VERCEL_ENV:"preview"},{MASTER001_DB_HOST:"untrusted.example"},
    {SUPABASE_URL:"https://fgajrdwtpvmhgnxhwjqs.supabase.co"},{MASTER001_PILOT_ENDS_AT:"2026-12-15T10:00:00Z"},
    {MASTER001_DB_CA:"not a certificate"}]) {
    const values:Record<string,string>={...env,...changes};
    expect(loadMaster001CabinetConfig((k)=>values[k]??"",now)).toBeNull();
  }
});

test("valid connection pins the session-pooler project and validates TLS",()=>{
  const values:Record<string,string>={...env,MASTER001_DB_CA:rootCertificates[0]};
  const config=loadMaster001CabinetConfig((k)=>values[k]??"",now);
  expect(config?.connection).toMatchObject({
    user:"go_irl_master001_prod_login.tygfsvjkznypilfyyvdc",host:env.MASTER001_DB_HOST,port:5432,
    ssl:{rejectUnauthorized:true},
  });
  values.VERCEL_ENV="preview";
  expect(loadMaster001CabinetConfig((k)=>values[k]??"",now)).toBeNull();
});

function fixture() {
  let clock=now;
  let active=true;
  const config={
    owner:owner.userKey, startsAt:now-1000, endsAt:now+60_000, hashKey:Buffer.alloc(32,1),botScope:"fixture",
    connection:{} as never,
  };
  const query=vi.fn(async (sql:string,params:Array<string|number>)=>{
    if(sql.includes("resolve_production_pilot_owner")) {
      expect(params).toEqual([owner.userKey]);
      return {rows: active ? [{resolved_role:"admin",resolved_telegram_id:"55"}] : []};
    }
    expect(sql).toMatch(/SELECT payload FROM go_irl_master001_private\.drafts/u);
    expect(params).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/u),55]);
    return {rows:[{payload:{sourceKey:"master:77",status:"needs_review",priceText:"Стрижка | 500 Kč",exactAddress:"Условный адрес",issues:[]}}]};
  });
  const database=vi.fn(()=>({query}));
  const handle=createMaster001CabinetHandler({config:()=>config,database,now:()=>clock});
  return {handle,query,database,disable:()=>{active=false;},expire:()=>{clock=config.endsAt;}};
}

test("existing cabinet client fetches the verified owner's projection, not the storage row",async()=>{
  const {handle,query}=fixture();
  const status=await handle({action:master001CabinetStatus},owner);
  expect(status.status).toBe(200);
  expect(status.headers.get("cache-control")).toBe("private, no-store");
  await expect(status.json()).resolves.toEqual({enabled:true,expiresAtMs:now+60_000});
  const fetcher: typeof fetch=async (url,init)=>{
    expect(url).toBe("/api/admin/session");
    expect(init).toMatchObject({method:"POST",cache:"no-store",credentials:"omit",redirect:"error",headers:{authorization:"Bearer fixture-jwt"}});
    return handle(JSON.parse(String(init?.body)),owner);
  };
  await expect(master001Draft("master:77","fixture-jwt",undefined,fetcher)).resolves.toEqual({
    status:"needs_review",priceText:"Стрижка | 500 Kč",exactAddress:"Условный адрес",issues:[],
  });
  expect(query).toHaveBeenCalledTimes(3);
});

test("rejects foreign accounts and caller-supplied identity before the DB; hides revoked or expired access",async()=>{
  const {handle,database,disable,expire}=fixture();
  const action={action:master001CabinetRead,sourceKey:"master:77"};
  expect((await handle(action,{...owner,userKey:"other"})).status).toBe(404);
  expect((await handle({...action,ownerId:55},owner)).status).toBe(400);
  expect(database).not.toHaveBeenCalled();
  expire();
  expect((await handle(action,owner)).status).toBe(404);
  disable();
  expect((await handle({action:master001CabinetStatus},owner)).status).toBe(404);
});

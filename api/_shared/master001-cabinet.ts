import { X509Certificate } from "node:crypto";
import { checkServerIdentity } from "node:tls";
import { Pool } from "pg";
import type { AuthorizedAdmin } from "./admin-authorization.js";
import { readEnv } from "./env.js";
import { PostgresMasterDraftStore, type MasterDraftSqlClient } from "./master-bot-postgres.js";
import { isMaster001DraftKey, isMaster001ReviewDraft } from "../../src/admin/master001TestDraftContract.js";

export const master001CabinetStatus = "master001_review_status";
export const master001CabinetRead = "master001_review_draft";
const prodRef = "tygfsvjkznypilfyyvdc";
const directHost = `db.${prodRef}.supabase.co`;
const login = "go_irl_master001_prod_login";
const worker = "go_irl_master001_prod_worker";
const maxWindow = 30 * 60 * 1000;

type ReadEnvironment = (name: string) => string;

export function loadMaster001CabinetConfig(get: ReadEnvironment, now: number) {
  if (get("MASTER001_CABINET_ENABLED") !== "1" || get("VERCEL") !== "1" ||
    get("VERCEL_ENV") !== "production" || get("VERCEL_TARGET_ENV") !== "production" ||
    get("SUPABASE_URL").replace(/\/$/u,"") !== `https://${prodRef}.supabase.co`) return null;
  const owner = get("MASTER001_OWNER_USER_KEY");
  const startsAt = Date.parse(get("MASTER001_PILOT_STARTS_AT"));
  const endsAt = Date.parse(get("MASTER001_PILOT_ENDS_AT"));
  const hash = get("MASTER001_DRAFT_HASH_KEY");
  const botScope = get("MASTER001_BOT_SCOPE");
  const host = get("MASTER001_DB_HOST");
  const password = get("MASTER001_DB_PASSWORD");
  const ca = get("MASTER001_DB_CA").replace(/\\n/gu, "\n");
  const direct = host === directHost;
  if (!/^[A-Za-z0-9:_-]{1,128}$/u.test(owner) || !Number.isFinite(startsAt) ||
    !Number.isFinite(endsAt) || endsAt <= startsAt || endsAt - startsAt > maxWindow ||
    now < startsAt || now >= endsAt || !/^[0-9a-f]{64}$/iu.test(hash) ||
    !/^[A-Za-z0-9_-]{1,64}$/u.test(botScope) || !password ||
    (!direct && !/^aws-\d+-[a-z]{2}(?:-[a-z]+)+-\d\.pooler\.supabase\.com$/u.test(host))) return null;
  try {
    const certs = ca.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/gu);
    if (!certs?.length || certs.length > 4 || ca.length > 24_000 || certs.join("\n") !== ca.trim()) return null;
    certs.forEach((value) => { new X509Certificate(value); });
  } catch { return null; }
  return {owner,startsAt,endsAt,botScope,hashKey:Buffer.from(hash,"hex"),connection:{
    host, port:5432, database:"postgres", user:direct ? login : `${login}.${prodRef}`, password,
    ssl:{ca, rejectUnauthorized:true, checkServerIdentity:(_host:string, peer:Parameters<typeof checkServerIdentity>[1]) => checkServerIdentity(host,peer)},
    max:1, idleTimeoutMillis:5000, connectionTimeoutMillis:3000, query_timeout:4000, statement_timeout:3500,
    allowExitOnIdle:true,
  }};
}
type Config = NonNullable<ReturnType<typeof loadMaster001CabinetConfig>>;

let pool: Pool | undefined;
function database(config: Config): MasterDraftSqlClient {
  if (!pool) {
    pool = new Pool(config.connection);
    // Idle socket errors must not include DB errors or credentials in logs.
    pool.on("error", () => {});
  }
  const activePool = pool;
  return {async query(sql, values) {
    const session = await activePool.connect();
    let discard = false;
    try {
      await session.query("BEGIN READ ONLY");
      await session.query(`SET LOCAL ROLE ${worker}`);
      const result = await session.query<Record<string,unknown>>(sql,values);
      await session.query("COMMIT");
      return {rows:result.rows};
    } catch (error) {
      // If the driver timed out, do not keep that socket around with unclear state.
      discard = true;
      throw error;
    } finally { session.release(discard); }
  }};
}

const reply = (status: number, body: object) => new Response(JSON.stringify(body), {status,headers:{
  "content-type":"application/json; charset=utf-8","cache-control":"private, no-store",
  "x-content-type-options":"nosniff","vary":"Authorization",
}});
type Dependency = { config: () => Config | null; database: (config: Config) => MasterDraftSqlClient; now: () => number };

export function createMaster001CabinetHandler(deps: Dependency) {
  return async (payload: unknown, admin: AuthorizedAdmin) => {
    const config = deps.config();
    if (!config || config.owner !== admin.userKey) return reply(404,{error:"not_found"});
    if (!payload || typeof payload !== "object" || Array.isArray(payload) || !("action" in payload))
      return reply(400,{error:"invalid_draft_request"});
    const available = payload.action === master001CabinetStatus && Object.keys(payload).length === 1;
    const sourceKey = "sourceKey" in payload ? payload.sourceKey : null;
    if (!available && (payload.action !== master001CabinetRead || Object.keys(payload).length !== 2 || !isMaster001DraftKey(sourceKey)))
      return reply(400,{error:"invalid_draft_request"});
    try {
      const sql = deps.database(config);
      const {rows} = await sql.query(`SELECT resolved_role, resolved_telegram_id
        FROM go_irl_master001_private.resolve_production_pilot_owner()
        WHERE canonical_user_key = $1`, [admin.userKey]);
      const row = rows[0], ownerId = Number(row?.resolved_telegram_id);
      if (rows.length !== 1 || row.resolved_role !== admin.role ||
        !Number.isSafeInteger(ownerId) || ownerId < 1 || deps.now() >= config.endsAt) return reply(404,{error:"not_found"});
      if (available) return reply(200,{enabled:true,expiresAtMs:config.endsAt});

      const draft = await new PostgresMasterDraftStore({sql,botScope:config.botScope,hashKey:config.hashKey})
        .readForVerifiedOwner(ownerId,sourceKey as string);
      if (!draft || deps.now() >= config.endsAt) return reply(404,{error:"not_found"});
      if (!isMaster001ReviewDraft(draft)) return reply(503,{error:"review_unavailable"});
      return reply(200,{status:draft.status,priceText:draft.priceText,exactAddress:draft.exactAddress,issues:draft.issues});
    } catch { return reply(503,{error:"review_unavailable"}); }
  };
}

export const handleMaster001CabinetAction = createMaster001CabinetHandler({
  config:() => loadMaster001CabinetConfig(readEnv,Date.now()),database,now:Date.now,
});

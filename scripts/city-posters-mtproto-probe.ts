import { exactMessagePresent } from "./city-posters-mtproto-consumer-core.ts";
import { MemoryStorage } from "jsr:@mtcute/core@0.32.2";
import { TelegramClient } from "jsr:@mtcute/deno@0.32.2";
import { resolveCityTelegramChatId, resolveCityTelegramUsername } from "../api/_shared/telegram-city-publication-core.ts";

type Publication = {
  event_id: string;
  city_id: string;
  telegram_chat_id: number;
  telegram_message_id: number;
  expires_at: string;
  deleted_at: string | null;
  last_error: string | null;
};

const env = (name: string) => {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`del000_probe_missing_env:${name}`);
  return value;
};
const integer = (name: string) => {
  const value = Number(env(name));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`del000_probe_invalid_integer:${name}`);
  return value;
};

const supabaseUrl = env("SUPABASE_URL").replace(/\/$/, "");
const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");
const telegram = new TelegramClient({
  apiId: integer("TELEGRAM_API_ID"),
  apiHash: env("TELEGRAM_API_HASH"),
  storage: new MemoryStorage(),
  disableUpdates: true,
});

const limit = integer("DEL000_PROBE_LIMIT");
if (limit > 100) throw new Error("del000_probe_limit_exceeded");
const headers = { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
const url = new URL(`${supabaseUrl}/rest/v1/city_posters_telegram_publications`);
url.searchParams.set("select", "event_id,city_id,telegram_chat_id,telegram_message_id,expires_at,deleted_at,last_error");
url.searchParams.set("expires_at", `lte.${new Date().toISOString()}`);
url.searchParams.set("deleted_at", "is.null");
url.searchParams.set("last_error", "like.terminal_*");
url.searchParams.set("order", "expires_at.asc,event_id.asc");
url.searchParams.set("limit", String(limit));

const response = await fetch(url, { headers });
if (!response.ok) throw new Error(`del000_probe_ledger_lookup_failed:${response.status}`);
const rows = await response.json() as Publication[];
if (!Array.isArray(rows) || rows.length > limit) throw new Error("del000_probe_invalid_response");

const result: Array<Record<string, unknown>> = [];
try {
  await telegram.start({ botToken: env("TELEGRAM_BOT_TOKEN") });
  for (const row of rows) {
    const expectedChatId = resolveCityTelegramChatId(row.city_id);
    const username = resolveCityTelegramUsername(row.city_id);
    const base = { event_id: row.event_id, city_id: row.city_id, message_id: row.telegram_message_id };
    if (!expectedChatId || !username || row.telegram_chat_id !== expectedChatId) {
      result.push({ ...base, state: "ambiguous", reason: "target_identity_mismatch" });
      continue;
    }
    try {
      const chat = await telegram.getChat(username);
      if (chat.id !== expectedChatId) {
        result.push({ ...base, state: "ambiguous", reason: "resolved_chat_identity_mismatch" });
        continue;
      }
      const message = exactMessagePresent(await telegram.getMessages(chat.id, [row.telegram_message_id]),row.telegram_message_id);
      result.push({ ...base, state: message ? "present" : "absent", evidence: "mtproto_getMessages", read_only: true });
    } catch {
      result.push({ ...base, state: "ambiguous", reason: "mtproto_read_failed" });
    }
  }
} finally {
  await telegram.destroy();
}

const summary = result.reduce<Record<string, number>>((acc, row) => {
  const state = String(row.state);
  acc[state] = (acc[state] || 0) + 1;
  return acc;
}, {});
console.log(JSON.stringify({ read_only: true, total: rows.length, summary, results: result }));

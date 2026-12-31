import type { SupabaseClient } from "@supabase/supabase-js";

/** Puts the hint above Start into the empty bot chat, once. The texts live in the bot function. */
export async function ensureBotStartDescription(
  client: Pick<SupabaseClient, "from">,
  supabaseUrl: string,
  serviceRoleKey: string,
  fetchImpl: typeof fetch = fetch,
) {
  const settings = await client.from("telegram_reminder_settings")
    .select("audience,bot_descriptions_previous,bot_descriptions_set_at").eq("id", true).single();
  if (settings.error) throw new Error("bot_description_settings_failed");
  if (settings.data.audience !== "everyone" || settings.data.bot_descriptions_set_at) return "unchanged" as const;

  const call = async (dryRun: boolean) => {
    const response = await fetchImpl(`${supabaseUrl.replace(/\/+$/, "")}/functions/v1/telegramEventSupergroup`, {
      method: "POST",
      headers: { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}`, "content-type": "application/json" },
      body: JSON.stringify({ action: "set_bot_descriptions", dry_run: dryRun }),
    });
    const body = await response.json().catch(() => null) as { updated?: boolean; previous?: Record<string, string> } | null;
    if (!response.ok || body?.updated !== !dryRun || !body.previous) throw new Error("bot_description_failed");
    return body.previous;
  };
  const save = async (values: Record<string, unknown>) => {
    const { error } = await client.from("telegram_reminder_settings").update(values).eq("id", true);
    if (error) throw new Error("bot_description_save_failed");
  };

  // Keep the old texts first: a repeated attempt must not replace them with the new ones.
  if (!settings.data.bot_descriptions_previous) await save({ bot_descriptions_previous: await call(true) });
  await call(false);
  await save({ bot_descriptions_set_at: new Date().toISOString() });
  return "set" as const;
}

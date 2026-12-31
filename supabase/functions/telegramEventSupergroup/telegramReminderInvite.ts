import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

export type ReminderInviteMode = "off" | "on" | "ask" | "quiet";
type InviteLanguage = "ru" | "uk" | "cs" | "en" | "pl" | "sk";

export const reminderInviteCopy: Record<InviteLanguage, { ask: string; button: string; on: string }> = {
  ru: { ask: "Напомнить за 3 часа, чтобы вы не забыли? Ещё напишу, если событие перенесут или отменят.\n\n👉 Откроется бот: нажмите там кнопку внизу. Это нужно только один раз.", button: "🔔 Да, напомнить", on: "🔔 Напомню за 3 часа." },
  uk: { ask: "Нагадати за 3 години, щоб ви не забули? Ще напишу, якщо подію перенесуть або скасують.\n\n👉 Відкриється бот: натисніть там кнопку внизу. Це потрібно лише один раз.", button: "🔔 Так, нагадати", on: "🔔 Нагадаю за 3 години." },
  cs: { ask: "Připomenout 3 hodiny předem, abyste nezapomněli? Napíšu i tehdy, když se událost přesune nebo zruší.\n\n👉 Otevře se bot: stiskněte v něm tlačítko dole. Stačí to jednou.", button: "🔔 Ano, připomenout", on: "🔔 Připomenu 3 hodiny předem." },
  en: { ask: "Shall I remind you 3 hours before, so you don't forget? I will also write if the event is moved or cancelled.\n\n👉 The bot will open: press the button at the bottom. You only need to do this once.", button: "🔔 Yes, remind me", on: "🔔 I will remind you 3 hours before." },
  pl: { ask: "Przypomnieć 3 godziny wcześniej, żeby nie zapomnieć? Napiszę też, jeśli wydarzenie zostanie przełożone lub odwołane.\n\n👉 Otworzy się bot: naciśnij w nim przycisk na dole. Wystarczy raz.", button: "🔔 Tak, przypomnij", on: "🔔 Przypomnę 3 godziny wcześniej." },
  sk: { ask: "Pripomenúť 3 hodiny vopred, aby ste nezabudli? Napíšem aj vtedy, keď sa udalosť presunie alebo zruší.\n\n👉 Otvorí sa bot: stlačte v ňom tlačidlo dole. Stačí to raz.", button: "🔔 Áno, pripomenúť", on: "🔔 Pripomeniem 3 hodiny vopred." },
};

/** Opens the private chat with a Start button; the bot then receives `/start remind_<event>`. */
export const reminderStartUrl = (activityId: string) => `https://t.me/GOirl_bot?start=remind_${activityId}`;

/** An invitation is an extra: whatever goes wrong, the join itself stays as it was. */
export const noteTelegramGroupJoin = async (supabase: SupabaseClient, input: {
  userKey: string;
  activityId: string;
  chat?: { id?: number; type?: string };
  threadId?: number;
  /** A card shared from the app: Telegram does not tell which chat it is in. */
  sharedCard?: boolean;
}): Promise<ReminderInviteMode> => {
  const inGroup = Number.isSafeInteger(input.chat?.id) && ["group", "supergroup"].includes(input.chat?.type || "");
  if (!inGroup && !input.sharedCard) return "off";
  try {
    const { data, error } = await supabase.rpc("go_irl_note_telegram_group_join", {
      p_user_key: input.userKey,
      p_activity_id: input.activityId,
      p_chat_id: inGroup ? input.chat!.id : null,
      p_thread_id: inGroup ? input.threadId ?? null : null,
    });
    return !error && (data === "on" || data === "ask" || data === "quiet") ? data : "off";
  } catch {
    return "off";
  }
};

/** Shown by Telegram in the empty chat above the Start button, whose name differs between apps. */
export const botDescriptions: Record<InviteLanguage, string> = {
  ru: "Нажмите кнопку внизу 👇 и я напомню о событиях, на которые вы записались.\n\nНапишу за 3 часа до начала, а ещё если событие перенесут или отменят.",
  uk: "Натисніть кнопку внизу 👇 і я нагадаю про події, на які ви записалися.\n\nНапишу за 3 години до початку, а ще якщо подію перенесуть або скасують.",
  cs: "Stiskněte tlačítko dole 👇 a připomenu vám události, na které jste se přihlásili.\n\nNapíšu 3 hodiny předem a také když se událost přesune nebo zruší.",
  en: "Press the button below 👇 and I will remind you about the events you joined.\n\nI write 3 hours before the start, and if an event is moved or cancelled.",
  pl: "Naciśnij przycisk na dole 👇 a przypomnę o wydarzeniach, na które się zapisano.\n\nNapiszę 3 godziny wcześniej, a także gdy wydarzenie zostanie przełożone lub odwołane.",
  sk: "Stlačte tlačidlo dole 👇 a pripomeniem vám udalosti, na ktoré ste sa prihlásili.\n\nNapíšem 3 hodiny vopred a tiež keď sa udalosť presunie alebo zruší.",
};

/** Returns the previous texts, so a release can be undone. Russian is also the default, as in the bot's answers. */
export const setBotDescriptions = async (
  telegramApi: <T>(method: string, body?: Record<string, unknown>) => Promise<T>,
  dryRun = false,
) => {
  const previous: Record<string, string> = {};
  for (const code of ["", ...Object.keys(botDescriptions)] as Array<"" | InviteLanguage>) {
    const current = await telegramApi<{ description?: string }>("getMyDescription", { language_code: code });
    previous[code || "default"] = current?.description || "";
  }
  if (!dryRun) for (const code of ["", ...Object.keys(botDescriptions)] as Array<"" | InviteLanguage>) {
    await telegramApi("setMyDescription", { language_code: code, description: botDescriptions[code || "ru"] });
  }
  return { updated: !dryRun, previous };
};

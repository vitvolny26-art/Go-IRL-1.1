import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

export type ReminderInviteMode = "off" | "on" | "ask" | "quiet";
type InviteLanguage = "ru" | "uk" | "cs" | "en" | "pl" | "sk";

export const reminderInviteCopy: Record<InviteLanguage, { ask: string; button: string; on: string }> = {
  ru: { ask: "Напомнить за 3 часа, чтобы вы не забыли? Ещё напишу, если событие перенесут или отменят.", button: "🔔 Да, напомнить", on: "🔔 Напомню за 3 часа." },
  uk: { ask: "Нагадати за 3 години, щоб ви не забули? Ще напишу, якщо подію перенесуть або скасують.", button: "🔔 Так, нагадати", on: "🔔 Нагадаю за 3 години." },
  cs: { ask: "Připomenout 3 hodiny předem, abyste nezapomněli? Napíšu i tehdy, když se událost přesune nebo zruší.", button: "🔔 Ano, připomenout", on: "🔔 Připomenu 3 hodiny předem." },
  en: { ask: "Shall I remind you 3 hours before, so you don't forget? I will also write if the event is moved or cancelled.", button: "🔔 Yes, remind me", on: "🔔 I will remind you 3 hours before." },
  pl: { ask: "Przypomnieć 3 godziny wcześniej, żeby nie zapomnieć? Napiszę też, jeśli wydarzenie zostanie przełożone lub odwołane.", button: "🔔 Tak, przypomnij", on: "🔔 Przypomnę 3 godziny wcześniej." },
  sk: { ask: "Pripomenúť 3 hodiny vopred, aby ste nezabudli? Napíšem aj vtedy, keď sa udalosť presunie alebo zruší.", button: "🔔 Áno, pripomenúť", on: "🔔 Pripomeniem 3 hodiny vopred." },
};

/** Opens the private chat with a Start button; the bot then receives `/start remind_<event>`. */
export const reminderStartUrl = (activityId: string) => `https://t.me/GOirl_bot?start=remind_${activityId}`;

/** An invitation is an extra: whatever goes wrong, the join itself stays as it was. */
export const noteTelegramGroupJoin = async (supabase: SupabaseClient, input: {
  userKey: string;
  activityId: string;
  chat?: { id?: number; type?: string };
  threadId?: number;
}): Promise<ReminderInviteMode> => {
  if (!Number.isSafeInteger(input.chat?.id) || !["group", "supergroup"].includes(input.chat?.type || "")) return "off";
  try {
    const { data, error } = await supabase.rpc("go_irl_note_telegram_group_join", {
      p_user_key: input.userKey,
      p_activity_id: input.activityId,
      p_chat_id: input.chat!.id,
      p_thread_id: input.threadId ?? null,
    });
    return !error && (data === "on" || data === "ask" || data === "quiet") ? data : "off";
  } catch {
    return "off";
  }
};

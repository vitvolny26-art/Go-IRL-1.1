import type { SupabaseClient } from "@supabase/supabase-js";

type GroupReminderRow = {
  telegram_user_id: string;
  chat_id: number;
  thread_id: number | null;
  activity_id: string;
  title_ru: string | null;
  title_cs: string | null;
  event_time: string;
  address: string | null;
  language_code: string | null;
};

const copy = {
  ru: { soon: "🔔 Скоро начало, вы записаны:", hint: "Здесь сообщение легко пропустить. Присылать напоминания в личку?", yes: "Да, в личку", leave: "Не приду" },
  uk: { soon: "🔔 Скоро початок, ви записані:", hint: "Тут повідомлення легко пропустити. Надсилати нагадування особисто?", yes: "Так, особисто", leave: "Не прийду" },
  cs: { soon: "🔔 Brzy začínáme, jste přihlášeni:", hint: "Tady zprávu snadno přehlédnete. Posílat připomínky do soukromé zprávy?", yes: "Ano, soukromě", leave: "Nepřijdu" },
  en: { soon: "🔔 Starting soon, you have joined:", hint: "A message is easy to miss here. Shall I send reminders privately?", yes: "Yes, privately", leave: "I can't come" },
  pl: { soon: "🔔 Wkrótce początek, jesteś na liście:", hint: "Tutaj łatwo przeoczyć wiadomość. Wysyłać przypomnienia prywatnie?", yes: "Tak, prywatnie", leave: "Nie przyjdę" },
  sk: { soon: "🔔 Čoskoro začíname, ste prihlásení:", hint: "Tu správu ľahko prehliadnete. Posielať pripomienky súkromne?", yes: "Áno, súkromne", leave: "Neprídem" },
};

const reminderLanguage = (value: string | null) => {
  const code = (value || "").slice(0, 2).toLowerCase();
  return code in copy ? code as keyof typeof copy : "ru";
};

export const buildGroupReminder = (row: GroupReminderRow) => {
  const language = reminderLanguage(row.language_code);
  const text = copy[language];
  const title = (["cs", "sk", "pl"].includes(language) ? row.title_cs || row.title_ru : row.title_ru || row.title_cs) || "GO IRL";
  const address = row.address?.trim();
  return {
    chat_id: row.chat_id,
    ...(row.thread_id ? { message_thread_id: row.thread_id } : {}),
    text: [text.soon, `${title} · ${row.event_time}`, address ? `📍 ${address}` : "", "", text.hint]
      .filter((line, index) => line || index === 3).join("\n"),
    // Only this person sees the message. Without a button press this needs an administrator bot.
    ephemeral_message_parameters: { receiver_user_id: Number(row.telegram_user_id) },
    reply_markup: { inline_keyboard: [
      [{ text: `🔔 ${text.yes}`, url: `https://t.me/GOirl_bot?start=remind_${row.activity_id}` }],
      [{ text: text.leave, callback_data: `leave:${row.activity_id}` }],
    ] },
  };
};

export async function runGroupEventReminders(
  client: Pick<SupabaseClient, "rpc">,
  botToken: string,
  fetchImpl: typeof fetch = fetch,
) {
  const { data, error } = await client.rpc("go_irl_claim_group_event_reminders", { p_limit: 50 });
  if (error) throw new Error("group_reminders_claim_failed");
  const rows = (data || []) as GroupReminderRow[];
  let sent = 0;
  for (const row of rows) {
    const response = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildGroupReminder(row)),
    }).catch(() => null);
    if (response?.ok) sent += 1;
    else {
      const reason = await response?.json().catch(() => null) as { description?: string } | null | undefined;
      console.warn("group_reminder_failed", { status: response?.status ?? 0, reason: reason?.description?.slice(0, 120) });
    }
  }
  return { claimed: rows.length, sent, failed: rows.length - sent };
}

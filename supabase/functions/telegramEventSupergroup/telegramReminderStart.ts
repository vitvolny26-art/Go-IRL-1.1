import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { formatEventDate, joinedLabel, language } from "./activityJoinCallbackBase.ts";

type TelegramApi = <T>(method: string, body?: Record<string, unknown>) => Promise<T>;
type TelegramMessage = {
  text?: string;
  chat?: { id?: number; type?: string };
  from?: { id?: number; is_bot?: boolean; language_code?: string };
};
type TelegramCallback = {
  id?: string;
  data?: string;
  from?: { id?: number; language_code?: string };
  message?: { chat?: { id?: number; type?: string }; message_id?: number };
};
type StartResult = {
  result?: string;
  language?: string | null;
  event?: { activityId: string; titleRu: string | null; titleCs: string | null; date: string; time: string; willRemind: boolean } | null;
};

const startPattern = /^\/start(?:@[A-Za-z0-9_]+)?\s+remind_([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const stopCallback = "remindstop";

const copy = {
  ru: { done: "🔔 Готово! Напомню за 3 часа:", soon: "🔔 Готово! До этого события меньше 3 часов:", future: "Дальше буду напоминать обо всех событиях, куда вы запишетесь.", generic: "🔔 Готово! Буду напоминать за 3 часа до событий, куда вы запишетесь.", open: "Открыть событие", app: "Открыть GO IRL", stop: "Не напоминать", stopped: "Напоминания выключены. Об отмене или переносе события всё равно напишу.", unknown: "Сначала запишитесь на событие, и я смогу о нём напомнить.", failed: "Не получилось. Попробуйте ещё раз." },
  uk: { done: "🔔 Готово! Нагадаю за 3 години:", soon: "🔔 Готово! До цієї події менше 3 годин:", future: "Далі нагадуватиму про всі події, на які ви запишетеся.", generic: "🔔 Готово! Нагадуватиму за 3 години до подій, на які ви запишетеся.", open: "Відкрити подію", app: "Відкрити GO IRL", stop: "Не нагадувати", stopped: "Нагадування вимкнено. Про скасування чи перенесення події все одно напишу.", unknown: "Спочатку запишіться на подію, і я зможу про неї нагадати.", failed: "Не вдалося. Спробуйте ще раз." },
  cs: { done: "🔔 Hotovo! Připomenu 3 hodiny předem:", soon: "🔔 Hotovo! Do této události zbývají méně než 3 hodiny:", future: "Příště připomenu každou událost, na kterou se přihlásíte.", generic: "🔔 Hotovo! Budu připomínat 3 hodiny před událostmi, na které se přihlásíte.", open: "Otevřít událost", app: "Otevřít GO IRL", stop: "Nepřipomínat", stopped: "Připomínky jsou vypnuté. O zrušení nebo přesunu události napíšu i tak.", unknown: "Nejdřív se přihlaste na událost, pak ji mohu připomenout.", failed: "Nepodařilo se. Zkuste to znovu." },
  en: { done: "🔔 Done! I will remind you 3 hours before:", soon: "🔔 Done! This event starts in less than 3 hours:", future: "From now on I will remind you about every event you join.", generic: "🔔 Done! I will remind you 3 hours before the events you join.", open: "Open the event", app: "Open GO IRL", stop: "Don't remind me", stopped: "Reminders are off. I will still write if an event is cancelled or moved.", unknown: "Join an event first, then I can remind you about it.", failed: "That did not work. Please try again." },
  pl: { done: "🔔 Gotowe! Przypomnę 3 godziny wcześniej:", soon: "🔔 Gotowe! Do tego wydarzenia zostały mniej niż 3 godziny:", future: "Od teraz przypomnę o każdym wydarzeniu, na które się zapiszesz.", generic: "🔔 Gotowe! Będę przypominać 3 godziny przed wydarzeniami, na które się zapiszesz.", open: "Otwórz wydarzenie", app: "Otwórz GO IRL", stop: "Nie przypominaj", stopped: "Przypomnienia są wyłączone. O odwołaniu lub przełożeniu wydarzenia i tak napiszę.", unknown: "Najpierw zapisz się na wydarzenie, wtedy będę mógł o nim przypomnieć.", failed: "Nie udało się. Spróbuj ponownie." },
  sk: { done: "🔔 Hotovo! Pripomeniem 3 hodiny vopred:", soon: "🔔 Hotovo! Do tejto udalosti zostávajú menej ako 3 hodiny:", future: "Odteraz pripomeniem každú udalosť, na ktorú sa prihlásite.", generic: "🔔 Hotovo! Budem pripomínať 3 hodiny pred udalosťami, na ktoré sa prihlásite.", open: "Otvoriť udalosť", app: "Otvoriť GO IRL", stop: "Nepripomínať", stopped: "Pripomienky sú vypnuté. O zrušení alebo presune udalosti aj tak napíšem.", unknown: "Najprv sa prihláste na udalosť, potom ju môžem pripomenúť.", failed: "Nepodarilo sa. Skúste to znova." },
} as const;

export const parseReminderStart = (text: string | undefined) => text?.trim().match(startPattern)?.[1]?.toLowerCase() || null;

/** Start pressed after "remind me" is the permission itself; no second question. */
export const handleReminderStart = async ({ supabase, telegramApi, message, now = new Date() }: {
  supabase: SupabaseClient;
  telegramApi: TelegramApi;
  message: TelegramMessage | undefined;
  now?: Date;
}) => {
  const activityId = parseReminderStart(message?.text);
  const userId = Number(message?.from?.id);
  // In a private chat the chat and the sender are the same account.
  if (!activityId || message?.chat?.type !== "private" || message.from?.is_bot
    || !Number.isSafeInteger(userId) || userId <= 0 || message.chat.id !== userId) return { handled: false } as const;

  const { data, error } = await supabase.rpc("go_irl_start_telegram_reminders", {
    p_telegram_user_id: String(userId), p_activity_id: activityId,
  });
  const result = (data || {}) as StartResult;
  const uiLanguage = language(result.language || message.from?.language_code);
  const text = copy[uiLanguage];
  const event = result.event;
  const enabled = !error && result.result === "enabled";
  const title = event ? (["cs", "sk", "pl"].includes(uiLanguage) ? event.titleCs || event.titleRu : event.titleRu || event.titleCs) || "GO IRL" : "";
  await telegramApi("sendMessage", {
    chat_id: userId,
    text: error ? text.failed
      : !enabled ? text.unknown
        : event ? [joinedLabel(uiLanguage), event.willRemind ? text.done : text.soon, `${title} · ${formatEventDate(event.date, uiLanguage, now)} · ${event.time}`, "", text.future].join("\n")
          : text.generic,
    reply_markup: { inline_keyboard: [
      [{ text: event ? text.open : text.app, url: `https://t.me/GOirl_bot?startapp${event ? `=${event.activityId}` : ""}` }],
      ...(enabled ? [[{ text: text.stop, callback_data: stopCallback }]] : []),
    ] },
  });
  return { handled: true, outcome: error ? "failed" : result.result || "failed" } as const;
};

export const handleReminderStopCallback = async ({ supabase, telegramApi, callbackQuery }: {
  supabase: SupabaseClient;
  telegramApi: TelegramApi;
  callbackQuery: TelegramCallback | undefined;
}) => {
  const userId = Number(callbackQuery?.from?.id);
  if (callbackQuery?.data !== stopCallback || !callbackQuery.id || !Number.isSafeInteger(userId) || userId <= 0) {
    return { handled: false } as const;
  }
  const text = copy[language(callbackQuery.from?.language_code)];
  const { data, error } = await supabase.rpc("go_irl_stop_telegram_reminders", { p_telegram_user_id: String(userId) });
  const stopped = !error && data === true;
  await telegramApi("answerCallbackQuery", {
    callback_query_id: callbackQuery.id, text: stopped ? text.stopped : text.failed, show_alert: true,
  });
  return { handled: true, outcome: stopped ? "stopped" : "failed" } as const;
};

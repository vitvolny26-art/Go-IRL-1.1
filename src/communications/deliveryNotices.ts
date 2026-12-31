import type { Language } from "../types.js";
import type { CommunicationRoute } from "./contracts.js";

export type DeliveryNoticeKind = "request_approved" | "request_rejected" | "event_changed" | "event_cancelled";
export type DeliveryNoticeRow = {
  id: string;
  kind: DeliveryNoticeKind;
  activity_id: string | null;
  payload: { title?: Partial<Record<string, string>>; date?: string; time?: string } | null;
};

export const deliveryNoticeKinds: DeliveryNoticeKind[] = ["request_approved", "request_rejected", "event_changed", "event_cancelled"];

export const deliveryNoticeCopy: Record<Language, Record<DeliveryNoticeKind | "open" | "close" | "askTitle" | "askText" | "allow" | "working" | "failed", string>> = {
  ru: { request_approved: "Вас приняли на событие", request_rejected: "Вам отказали в участии", event_changed: "Событие изменилось", event_cancelled: "Событие отменено", open: "Открыть", close: "Закрыть", askTitle: "Напомнить в Telegram?", askText: "Бот напишет перед событием и если что-то изменится.", allow: "Разрешить", working: "Подключаем…", failed: "Не получилось. Попробуйте ещё раз." },
  uk: { request_approved: "Вас прийняли на подію", request_rejected: "Вам відмовили в участі", event_changed: "Подію змінено", event_cancelled: "Подію скасовано", open: "Відкрити", close: "Закрити", askTitle: "Нагадати в Telegram?", askText: "Бот напише перед подією та якщо щось зміниться.", allow: "Дозволити", working: "Підключаємо…", failed: "Не вдалося. Спробуйте ще раз." },
  cs: { request_approved: "Vaše účast byla schválena", request_rejected: "Vaše účast byla zamítnuta", event_changed: "Událost se změnila", event_cancelled: "Událost byla zrušena", open: "Otevřít", close: "Zavřít", askTitle: "Připomenout v Telegramu?", askText: "Bot napíše před událostí a když se něco změní.", allow: "Povolit", working: "Připojujeme…", failed: "Nepodařilo se. Zkuste to znovu." },
  en: { request_approved: "Your request was approved", request_rejected: "Your request was declined", event_changed: "The event has changed", event_cancelled: "The event was cancelled", open: "Open", close: "Close", askTitle: "Remind you in Telegram?", askText: "The bot will write before the event and if anything changes.", allow: "Allow", working: "Connecting…", failed: "That did not work. Try again." },
  pl: { request_approved: "Twoja prośba została przyjęta", request_rejected: "Twoja prośba została odrzucona", event_changed: "Wydarzenie się zmieniło", event_cancelled: "Wydarzenie odwołano", open: "Otwórz", close: "Zamknij", askTitle: "Przypomnieć w Telegramie?", askText: "Bot napisze przed wydarzeniem i gdy coś się zmieni.", allow: "Zezwól", working: "Łączymy…", failed: "Nie udało się. Spróbuj ponownie." },
  sk: { request_approved: "Vaša účasť bola schválená", request_rejected: "Vaša účasť bola zamietnutá", event_changed: "Udalosť sa zmenila", event_cancelled: "Udalosť bola zrušená", open: "Otvoriť", close: "Zavrieť", askTitle: "Pripomenúť v Telegrame?", askText: "Bot napíše pred udalosťou a keď sa niečo zmení.", allow: "Povoliť", working: "Pripájame…", failed: "Nepodarilo sa. Skúste to znova." },
};

export const deliveryNoticeDetails = (row: DeliveryNoticeRow, language: Language) => {
  const title = row.payload?.title;
  const name = title?.[language] || title?.en || title?.ru || title?.cs || "";
  return [name, row.payload?.date, row.payload?.time?.slice(0, 5)].filter(Boolean).join(" · ");
};

/** Telegram is linked, not refused, and the bot may not write yet. */
export const needsTelegramPermission = (routes: CommunicationRoute[]) => {
  const route = routes.find(({ channel }) => channel === "telegram");
  if (!route || route.readiness === "disabled" || route.readiness === "revoked") return false;
  if (route.consent === "denied" || route.consent === "revoked") return false;
  return route.readiness !== "ready"
    || !route.capabilities.includes("outbound")
    || !route.capabilities.includes("notification");
};

const askPauseMs = 14 * 24 * 60 * 60_000;
const dismissedKey = "go-irl-delivery-notices-dismissed";
const askedKey = "go-irl-telegram-permission-asked-at";
type NoticeStorage = Pick<Storage, "getItem" | "setItem">;

export const readDismissedNotices = (storage: NoticeStorage): string[] => {
  try {
    const value: unknown = JSON.parse(storage.getItem(dismissedKey) || "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

export const dismissNotice = (storage: NoticeStorage, id: string) => {
  try {
    storage.setItem(dismissedKey, JSON.stringify([...readDismissedNotices(storage), id].slice(-50)));
  } catch { /* the notice returns after a restart */ }
};

export const mayAskForTelegram = (storage: NoticeStorage, now: number) => {
  try {
    return now - Number(storage.getItem(askedKey) || 0) > askPauseMs;
  } catch {
    return true;
  }
};

export const rememberTelegramAsked = (storage: NoticeStorage, now: number) => {
  try {
    storage.setItem(askedKey, String(now));
  } catch { /* asking again is acceptable */ }
};

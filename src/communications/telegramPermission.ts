import type { Language } from "../types.js";
import { getTelegramWebApp } from "../telegram.js";
import { requestTelegramCommunicationVerification } from "./repository.js";

export type TelegramPermissionOutcome = "enabled" | "sent" | "unreachable";

export const telegramBotUrl = `https://t.me/${String(import.meta.env.VITE_GO_IRL_BOT_USERNAME || "GOirl_bot").replace(/^@/, "")}`;

export const telegramPermissionCopy: Record<Language, Record<TelegramPermissionOutcome | "openBot", string>> = {
  ru: { enabled: "Готово: напоминания будут приходить в Telegram.", sent: "Бот отправил вам сообщение. Нажмите в нём кнопку подтверждения.", unreachable: "Бот не может вам написать. Откройте его, нажмите «Старт» и попробуйте снова.", openBot: "Открыть бота" },
  uk: { enabled: "Готово: нагадування надходитимуть у Telegram.", sent: "Бот надіслав вам повідомлення. Натисніть у ньому кнопку підтвердження.", unreachable: "Бот не може вам написати. Відкрийте його, натисніть «Старт» і спробуйте ще раз.", openBot: "Відкрити бота" },
  cs: { enabled: "Hotovo: připomínky budou chodit do Telegramu.", sent: "Bot vám poslal zprávu. Potvrďte ji tlačítkem.", unreachable: "Bot vám nemůže napsat. Otevřete ho, stiskněte Start a zkuste to znovu.", openBot: "Otevřít bota" },
  en: { enabled: "Done: reminders will arrive in Telegram.", sent: "The bot sent you a message. Tap the confirmation button in it.", unreachable: "The bot cannot message you. Open it, press Start and try again.", openBot: "Open the bot" },
  pl: { enabled: "Gotowe: przypomnienia będą przychodzić w Telegramie.", sent: "Bot wysłał Ci wiadomość. Naciśnij w niej przycisk potwierdzenia.", unreachable: "Bot nie może do Ciebie napisać. Otwórz go, naciśnij Start i spróbuj ponownie.", openBot: "Otwórz bota" },
  sk: { enabled: "Hotovo: pripomienky budú chodiť do Telegramu.", sent: "Bot vám poslal správu. Potvrďte ju tlačidlom.", unreachable: "Bot vám nemôže napísať. Otvorte ho, stlačte Štart a skúste to znova.", openBot: "Otvoriť bota" },
};

/** Telegram's own dialog. Older clients and browsers have none and go straight to the bot. */
const requestWriteAccess = () => new Promise<boolean>((resolve) => {
  const webApp = getTelegramWebApp();
  if (!webApp?.initData || !webApp.requestWriteAccess || !webApp.isVersionAtLeast?.("6.9")) {
    resolve(true);
    return;
  }
  try {
    webApp.requestWriteAccess((allowed) => resolve(Boolean(allowed)));
  } catch {
    resolve(true);
  }
});

/** Call only from a tap on a button that says what is being allowed. */
export async function enableTelegramNotifications(): Promise<TelegramPermissionOutcome> {
  if (!await requestWriteAccess()) return "unreachable";
  return (await requestTelegramCommunicationVerification()).status;
}

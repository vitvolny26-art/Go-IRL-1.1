import { beautySlugFromPublicLink } from "./beauty/beautyPublicSlug";
import { getTelegramInitData, getTelegramWebApp } from "./telegram";
import type { Language } from "./types";
import type { PreparedTelegramShareResult } from "./telegramPreparedShare";

export const preparedTelegramBeautyShareEndpoint = "https://go-irl.fun/api/telegram/prepared-beauty-share";

const beautySlugFromUrl = beautySlugFromPublicLink;

const dateParts = (value: string) => {
  const [date = "", time = ""] = value.split("·").map((part) => part.trim());
  return { date, time };
};

export const canPrepareBeautyTelegramShare = (url: string) => Boolean(beautySlugFromUrl(url));

export async function sharePreparedTelegramBeauty(
  url: string,
  dateLabel: string,
  language: Language,
): Promise<PreparedTelegramShareResult> {
  const webApp = getTelegramWebApp();
  const initData = getTelegramInitData();
  const slug = beautySlugFromUrl(url);
  if (!webApp?.shareMessage || !initData || !slug || (webApp.isVersionAtLeast && !webApp.isVersionAtLeast("8.0"))) return "unavailable";

  const { date, time } = dateParts(dateLabel);
  try {
    const response = await fetch(preparedTelegramBeautyShareEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ initData, slug, language, date, time }),
    });
    if (!response.ok) return "unavailable";

    const payload = await response.json() as { preparedMessageId?: unknown };
    const preparedMessageId = payload.preparedMessageId;
    if (typeof preparedMessageId !== "string" || !preparedMessageId) return "unavailable";

    return await new Promise<PreparedTelegramShareResult>((resolve) => {
      let settled = false;
      const finish = (result: PreparedTelegramShareResult) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        resolve(result);
      };
      // A native picker may remain open while the user selects recipients.
      // Never launch a second share flow just because that picker is still open.
      const timeout = window.setTimeout(() => finish("cancelled"), 120_000);
      try {
        webApp.shareMessage?.(preparedMessageId, (success) => finish(success ? "shared" : "cancelled"));
      } catch {
        finish("unavailable");
      }
    });
  } catch {
    return "unavailable";
  }
}

export type MessagingHealthSnapshot = {
  ok: boolean;
  workerEnabled: boolean;
  providers: string[];
  reminders: Record<string, number>;
  notifications: Record<string, number>;
  oldestDueAgeSeconds: number;
  checkedAt: string;
};

type AlertClaim = (alertKey: string, cooldownSeconds: number) => Promise<boolean>;

type OperatorAlertOptions = {
  botToken: string;
  chatId: string;
  claim: AlertClaim;
  fetchImpl?: typeof fetch;
  cooldownSeconds?: number;
};

const compactErrorCode = (value: string) =>
  value.replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 72) || "unknown";

export const buildMessagingHealthAlert = (health: MessagingHealthSnapshot) => {
  if (health.ok) return null;
  const reasons = [
    !health.workerEnabled ? "worker выключен" : null,
    health.oldestDueAgeSeconds >= 300
      ? `очередь просрочена на ${health.oldestDueAgeSeconds} сек.`
      : null,
  ].filter(Boolean);
  return [
    "🚨 GO IRL: проблема доставки сообщений",
    `Причина: ${reasons.join("; ") || "health check failed"}`,
    `Каналы: ${health.providers.join(", ") || "нет"}`,
    `Напоминания failed: ${health.reminders.failed || 0}`,
    `События failed: ${health.notifications.failed || 0}`,
    `Проверено: ${health.checkedAt}`,
  ].join("\n");
};

export const sendClaimedTelegramAlert = async (
  alertKey: string,
  message: string,
  options: OperatorAlertOptions,
) => {
  const cooldownSeconds = Math.max(60, options.cooldownSeconds ?? 1_800);
  if (!await options.claim(compactErrorCode(alertKey), cooldownSeconds)) {
    return { sent: false, reason: "cooldown" as const };
  }
  const response = await (options.fetchImpl || fetch)(
    `https://api.telegram.org/bot${options.botToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: options.chatId,
        text: message.slice(0, 4_000),
        disable_web_page_preview: true,
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`operator_alert_telegram_${response.status}`);
  }
  // HTTP success is insufficient: Telegram can return ok:false.
  // Keep the claim on ambiguous results to avoid automatic duplicate sends.
  let receipt: unknown;
  try {
    receipt = await response.json();
  } catch {
    throw new Error("operator_alert_telegram_invalid_receipt");
  }
  const data = receipt as { ok?: unknown; result?: { message_id?: unknown; chat?: { id?: unknown } } } | null;
  if (data?.ok !== true ||
      !Number.isSafeInteger(data.result?.message_id) ||
      Number(data.result?.message_id) <= 0 ||
      String(data.result?.chat?.id) !== options.chatId) {
    throw new Error("operator_alert_telegram_invalid_receipt");
  }
  return { sent: true, reason: "sent" as const };
};


export type OperatorIssues = {
  clientErrors: { kind: string; message: string; source: string; route: string; version: string; occurrences: number }[];
  jobErrors: { code: string; count: number }[];
  failedCalls: number;
  cronFailures: { job: string; count: number }[];
};

const repeatedFailures = 3;

/** One failure can be a hiccup; three in an hour, or any crashed screen, needs the owner. */
export const buildOperatorIssueAlerts = (issues: OperatorIssues) => {
  const alerts: { key: string; message: string }[] = [];
  const jobs = issues.jobErrors.filter(({ count }) => count >= repeatedFailures);
  const cron = issues.cronFailures.filter(({ count }) => count >= repeatedFailures);
  if (jobs.length || cron.length || issues.failedCalls >= repeatedFailures) {
    alerts.push({
      key: `background:${[...jobs.map(({ code }) => code), ...cron.map(({ job }) => job)].sort().join("_") || "calls"}`,
      message: [
        "🚨 GO IRL: фоновая задача падает несколько раз подряд",
        ...jobs.map(({ code, count }) => `• ${code}: ${count} раз за час`),
        ...cron.map(({ job, count }) => `• расписание ${job}: ${count} раз за час`),
        issues.failedCalls ? `• вызовов без ответа или с ошибкой: ${issues.failedCalls}` : null,
      ].filter(Boolean).join("\n"),
    });
  }
  const total = issues.clientErrors.reduce((sum, { occurrences }) => sum + occurrences, 0);
  if (total >= repeatedFailures || issues.clientErrors.some(({ kind }) => kind === "render")) {
    alerts.push({
      key: "client_errors",
      message: [
        `⚠️ GO IRL: ошибки в приложении за час – ${total}`,
        ...issues.clientErrors.slice(0, 5).map(({ kind, message, source, route, version, occurrences }) =>
          `• ${kind === "render" ? "экран сломался: " : ""}${message.slice(0, 140)} (${[route, source, version].filter(Boolean).join(", ")}) ×${occurrences}`),
      ].join("\n"),
    });
  }
  return alerts;
};

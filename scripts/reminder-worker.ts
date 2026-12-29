import { readEnv, requireEnv } from "../api/_shared/env.js";
import { handleReminderRun } from "../api/reminders/run.js";

async function main() {
  if (readEnv("REMINDER_WORKER_ENABLED") !== "true") {
    throw new Error("reminder_worker_disabled");
  }
  const secret = requireEnv("REMINDER_WORKER_SECRET");
  const request = new Request("https://go-irl.fun/api/reminders/run?mode=vps-reminder-only", {
    method: "POST",
    headers: { Authorization: "Bearer " + secret },
  });
  const response = await handleReminderRun(request);
  if (!response.ok) throw new Error("reminder_worker_http_" + response.status);
  const result = await response.json() as { reminders?: unknown; notifications?: unknown };
  if (!result || !result.reminders || !result.notifications) {
    throw new Error("reminder_worker_invalid_summary");
  }
  console.warn("reminder_vps_worker_ok", { checkedAt: new Date().toISOString() });
}
main().catch((error: unknown) => {
  const code = error instanceof Error ? error.message.replace(/[^a-zA-Z0-9_:-]/g, "").slice(0, 90) : "unknown";
  console.error("reminder_vps_worker_failed", { code });
  process.exitCode = 1;
});

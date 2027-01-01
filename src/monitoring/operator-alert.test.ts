import { describe, expect, it, vi } from "vitest";
import {
  buildMessagingHealthAlert,
  buildOperatorIssueAlerts,
  sendClaimedTelegramAlert,
  type MessagingHealthSnapshot,
} from "./operator-alert.js";

const health = (overrides: Partial<MessagingHealthSnapshot> = {}): MessagingHealthSnapshot => ({
  ok: true,
  workerEnabled: true,
  providers: ["telegram"],
  reminders: { failed: 0 },
  notifications: { failed: 0 },
  oldestDueAgeSeconds: 0,
  checkedAt: "2026-07-23T12:00:00.000Z",
  ...overrides,
});

describe("operator alert", () => {
  it("does not create an alert for a healthy worker", () => {
    expect(buildMessagingHealthAlert(health())).toBeNull();
  });

  it("describes disabled workers and overdue delivery", () => {
    expect(buildMessagingHealthAlert(health({
      ok: false,
      workerEnabled: false,
      oldestDueAgeSeconds: 901,
      reminders: { failed: 2 },
      notifications: { failed: 3 },
    }))).toContain("worker выключен; очередь просрочена на 901 сек.");
  });

  it("does not call Telegram while the alert is in cooldown", async () => {
    const fetchImpl = vi.fn();
    await expect(sendClaimedTelegramAlert("delivery-backlog", "alert", {
      botToken: "token",
      chatId: "123",
      claim: async () => false,
      fetchImpl,
    })).resolves.toEqual({ sent: false, reason: "cooldown" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends a claimed alert without link previews", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, result: { message_id: 42, chat: { id: 123 } } }), { status: 200 }));
    await expect(sendClaimedTelegramAlert("worker failure / unsafe", "alert", {
      botToken: "token",
      chatId: "123",
      claim: async (key, cooldown) => {
        expect(key).toBe("worker_failure___unsafe");
        expect(cooldown).toBe(1_800);
        return true;
      },
      fetchImpl,
    })).resolves.toEqual({ sent: true, reason: "sent" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.telegram.org/bottoken/sendMessage",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: "123",
          text: "alert",
          disable_web_page_preview: true,
        }),
      }),
    );
  });
  it("rejects Telegram ok:false despite HTTP 200", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: false }), { status: 200 }));
    await expect(sendClaimedTelegramAlert("error", "alert", {
      botToken: "token", chatId: "123", claim: async () => true, fetchImpl,
    })).rejects.toThrow("operator_alert_telegram_invalid_receipt");
  });

  it("rejects missing or mismatched Telegram receipts", async () => {
    for (const payload of ["{}", "not-json", JSON.stringify({ ok: true, result: { message_id: 1, chat: { id: 456 } } })]) {
      const fetchImpl = vi.fn().mockResolvedValue(new Response(payload, { status: 200 }));
      await expect(sendClaimedTelegramAlert("error", "alert", {
        botToken: "token", chatId: "123", claim: async () => true, fetchImpl,
      })).rejects.toThrow("operator_alert_telegram_invalid_receipt");
    }
  });
});

describe("operator issue alerts", () => {
  const issues = { clientErrors: [], jobErrors: [], failedCalls: 0, cronFailures: [] };
  const clientError = { kind: "error", message: "TypeError: x", source: "App:1:2", route: "/activities", version: "abc1234", occurrences: 1 };

  it("stays silent for a healthy hour and for single failures", () => {
    expect(buildOperatorIssueAlerts(issues)).toEqual([]);
    expect(buildOperatorIssueAlerts({
      clientErrors: [clientError],
      jobErrors: [{ code: "meta_pending_failed", count: 2 }],
      failedCalls: 2,
      cronFailures: [{ job: "cleanup", count: 1 }],
    })).toEqual([]);
  });

  it("reports a job that keeps failing", () => {
    const [alert, ...rest] = buildOperatorIssueAlerts({ ...issues, jobErrors: [{ code: "meta_social_relay_failed", count: 4 }] });
    expect(rest).toEqual([]);
    expect(alert.key).toBe("background:meta_social_relay_failed");
    expect(alert.message).toContain("meta_social_relay_failed: 4 раз за час");
  });

  it("reports repeated client errors and any crashed screen", () => {
    expect(buildOperatorIssueAlerts({ ...issues, clientErrors: [{ ...clientError, occurrences: 3 }] })[0].key).toBe("client_errors");
    expect(buildOperatorIssueAlerts({ ...issues, clientErrors: [{ ...clientError, kind: "render" }] })[0].message)
      .toContain("экран сломался: TypeError: x (/activities, App:1:2, abc1234) ×1");
  });
});

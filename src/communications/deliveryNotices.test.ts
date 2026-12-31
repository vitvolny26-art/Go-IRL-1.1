import { describe, expect, it } from "vitest";
import type { CommunicationRoute } from "./contracts";
import {
  deliveryNoticeDetails,
  dismissNotice,
  mayAskForTelegram,
  needsTelegramPermission,
  readDismissedNotices,
  rememberTelegramAsked,
} from "./deliveryNotices";

const memoryStorage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};
const route = (change: Partial<CommunicationRoute> = {}): CommunicationRoute => ({
  id: "r", userKey: "telegram:1", channel: "telegram", readiness: "ready",
  capabilities: ["contact", "inbound", "outbound", "notification"], consent: "granted", health: "healthy", ...change,
});

describe("delivery notices", () => {
  it("asks only when a linked Telegram may not receive messages yet", () => {
    expect(needsTelegramPermission([route()])).toBe(false);
    expect(needsTelegramPermission([])).toBe(false);
    expect(needsTelegramPermission([route({ readiness: "candidate", consent: "unknown", capabilities: ["contact"] })])).toBe(true);
    expect(needsTelegramPermission([route({ capabilities: ["contact", "inbound"] })])).toBe(true);
    expect(needsTelegramPermission([route({ readiness: "disabled" })])).toBe(false);
    expect(needsTelegramPermission([route({ readiness: "candidate", consent: "denied" })])).toBe(false);
  });

  it("waits two weeks before asking again", () => {
    const storage = memoryStorage();
    const day = 24 * 60 * 60_000;
    expect(mayAskForTelegram(storage, 100 * day)).toBe(true);
    rememberTelegramAsked(storage, 100 * day);
    expect(mayAskForTelegram(storage, 110 * day)).toBe(false);
    expect(mayAskForTelegram(storage, 115 * day)).toBe(true);
  });

  it("remembers closed notices and survives broken storage", () => {
    const storage = memoryStorage();
    dismissNotice(storage, "a");
    dismissNotice(storage, "b");
    expect(readDismissedNotices(storage)).toEqual(["a", "b"]);
    expect(readDismissedNotices({ getItem: () => "{broken", setItem: () => undefined })).toEqual([]);
  });

  it("shows the event name with its date", () => {
    expect(deliveryNoticeDetails({ id: "1", kind: "event_changed", activity_id: "a", payload: { title: { ru: "Волейбол", cs: "Volejbal" }, date: "2027-01-04", time: "18:00:00" } }, "cs"))
      .toBe("Volejbal · 2027-01-04 · 18:00");
    expect(deliveryNoticeDetails({ id: "1", kind: "event_cancelled", activity_id: null, payload: null }, "ru")).toBe("");
  });
});

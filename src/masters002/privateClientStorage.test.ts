import { describe, expect, it } from "vitest";
import { createMasters002Envelope, exportMasters002LocalCards, getMasters002ClientDirectoryTarget, importMasters002LocalCards, loadMasters002LocalCards, receiveMasters002LocalCard, saveMasters002LocalCard } from "./privateClientStorage";

const storage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
};

describe("MASTERS002 local client storage", () => {
  it("stores an encrypted card locally and deduplicates by booking id", () => {
    const local = storage();
    const envelope = createMasters002Envelope({ bookingId: "b1", clientId: "c1", masterId: "m1", serviceId: "s1", startsAtUtc: "2026-12-27T09:00:00Z", endsAtUtc: "2026-12-27T10:00:00Z", keyVersion: "k1" });
    saveMasters002LocalCard({ envelope, encryptedCard: "ciphertext", receivedAt: "2026-12-27T08:00:00Z" }, local);
    saveMasters002LocalCard({ envelope: { ...envelope, status: "delivered" }, encryptedCard: "ciphertext-2", receivedAt: "2026-12-27T08:01:00Z" }, local);
    expect(loadMasters002LocalCards(local)).toHaveLength(1);
    expect(loadMasters002LocalCards(local)[0]?.encryptedCard).toBe("ciphertext-2");
  });

  it("drops malformed data without exposing a parsing error", () => {
    const local = storage(); local.setItem("go-irl:masters002:private-client-cards:v1", JSON.stringify([{ clientName: "PII" }]));
    expect(loadMasters002LocalCards(local)).toEqual([]);
  });

  it("marks delivery only after local persistence", () => {
    const local = storage();
    const envelope = createMasters002Envelope({ bookingId: "b2", clientId: "c2", masterId: "m2", serviceId: "s2", startsAtUtc: "2026-12-27T09:00:00Z", endsAtUtc: "2026-12-27T10:00:00Z", keyVersion: "k1" });
    const received = receiveMasters002LocalCard(envelope, "ciphertext", local);
    expect(received.envelope.status).toBe("delivered");
    expect(loadMasters002LocalCards(local)[0]?.envelope.bookingId).toBe("b2");
  });

  it("exports only locally stored cards", () => {
    const local = storage();
    const envelope = createMasters002Envelope({ bookingId: "b3", clientId: "c3", masterId: "m3", serviceId: "s3", startsAtUtc: "2026-12-27T09:00:00Z", endsAtUtc: "2026-12-27T10:00:00Z", keyVersion: "k1" });
    saveMasters002LocalCard({ envelope, encryptedCard: "ciphertext", receivedAt: "2026-12-27T08:00:00Z" }, local);
    const exported = JSON.parse(exportMasters002LocalCards(local)) as { cards: unknown[] };
    expect(exported.cards).toHaveLength(1);
    expect(JSON.stringify(exported)).toContain("ciphertext");
  });

  it("restores a local backup and rejects malformed backups", () => {
    const source = storage();
    const envelope = createMasters002Envelope({ bookingId: "backup-1", clientId: "c1", masterId: "m1", serviceId: "s1", startsAtUtc: "2026-12-27T09:00:00Z", endsAtUtc: "2026-12-27T10:00:00Z", keyVersion: "k1" });
    saveMasters002LocalCard({ envelope, encryptedCard: "ciphertext", receivedAt: "2026-12-27T08:00:00Z" }, source);
    const target = storage();
    expect(importMasters002LocalCards(exportMasters002LocalCards(source), target)).toBe(1);
    expect(loadMasters002LocalCards(target)[0]?.envelope.bookingId).toBe("backup-1");
    expect(() => importMasters002LocalCards(JSON.stringify({ schemaVersion: 1, cards: [{ clientName: "PII" }] }), target)).toThrow("masters002_invalid_backup");
  });

  it("keeps the My Clients destination local or personal-Zoho only", () => {
    expect(getMasters002ClientDirectoryTarget(null).mode).toBe("local");
    expect(getMasters002ClientDirectoryTarget({ mode: "zoho", url: "https://crm.zoho.eu/crm/org1/tab/Contacts", label: "Zoho" })).toMatchObject({ mode: "zoho", url: "https://crm.zoho.eu/crm/org1/tab/Contacts" });
  });
});

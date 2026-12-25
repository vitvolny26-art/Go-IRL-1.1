import { describe, expect, it, vi } from "vitest";
import { makePilotCard, makeActivityPilotCard, PILOT_ACTIVITY_ID, PILOT_EVENT_ID, runInstagramPilot, type PilotDependencies } from "./instagram-city-poster-pilot.js";
const origin = "https://example.supabase.co";
const valid = {
  eventId: PILOT_EVENT_ID, cityId: "olomouc", status: "published",
  imageUrl: origin + "/storage/v1/object/public/city-posters-media/afishi/olomouc/poster.jpg",
  title: "Kvarky a škvarky", description: "Výstava", verified: true, occurrenceStatus: "scheduled",
  endsAt: "2027-03-21T23:00:00Z", sourceUrl: "https://muo.cz/vystavy/kvarky-a-skvarky/",
};
const now = Date.parse("2026-12-25T20:00:00Z");
describe("Instagram one-card pilot", () => {
  it("uses only approved catalogue content and stable fingerprint", async () => {
    const first = await makePilotCard(valid, origin, now);
    expect(first.expiresAt).toBe("2027-03-21T23:00:00.000Z");
    expect(first.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(first.caption).toContain(valid.title);
    expect(await makePilotCard(valid, origin, now)).toEqual(first);
    expect((await makePilotCard({ ...valid, description: "Changed" }, origin, now)).fingerprint).not.toEqual(first.fingerprint);
  });
  it.each([
    { cityId: "brno" }, { status: "draft" }, { eventId: "other" }, { verified: false },
    { occurrenceStatus: "cancelled" }, { endsAt: "2026-12-01T00:00:00Z" },
    { imageUrl: "https://evil.example/x.jpg" }, { sourceUrl: "https://evil.example/x" },
  ])("rejects unpublished, expired or untrusted inputs: %j", async override => {
    await expect(makePilotCard({ ...valid, ...override }, origin, now)).rejects.toThrow();
  });
  it("claims once before publish and blocks repeated request", async () => {
    const card = await makePilotCard(valid, origin, now);
    const deps: PilotDependencies = {
      loadCard: vi.fn().mockResolvedValue(card), readRecord: vi.fn().mockResolvedValue({status:"published",media_id:"m"}),
      claim: vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
      publish: vi.fn().mockResolvedValue({containerId:"c",mediaId:"m"}), finish: vi.fn().mockResolvedValue(undefined),
      markReview: vi.fn().mockResolvedValue(undefined),
    };
    expect((await runInstagramPilot("wrong",deps)).status).toBe(409);
    expect(deps.claim).not.toHaveBeenCalled();
    expect((await runInstagramPilot(card.fingerprint,deps)).status).toBe(200);
    expect((await runInstagramPilot(card.fingerprint,deps)).status).toBe(409);
    expect(deps.publish).toHaveBeenCalledTimes(1);
    expect(deps.finish).toHaveBeenCalledWith({containerId:"c",mediaId:"m"});
  });
  it("never republishes on ambiguous failure", async () => {
    const card = await makePilotCard(valid, origin, now);
    const deps: PilotDependencies = {
      loadCard: vi.fn().mockResolvedValue(card), readRecord: vi.fn().mockResolvedValue({status:"needs_review",media_id:null}),
      claim: vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
      publish: vi.fn().mockRejectedValue(new Error("network")), finish: vi.fn(),
      markReview: vi.fn().mockResolvedValue(undefined),
    };
    expect((await runInstagramPilot(card.fingerprint,deps)).status).toBe(503);
    expect(deps.markReview).toHaveBeenCalledTimes(1);
    expect((await runInstagramPilot(card.fingerprint,deps)).status).toBe(409);
    expect(deps.publish).toHaveBeenCalledTimes(1);
  });
});
describe("Instagram public Activity pilot", () => {
  const validActivity = { eventId: PILOT_ACTIVITY_ID, cityId: "olomouc", categoryId: "sport",
    visibility: "public", title: "\u0412\u043e\u043b\u0435\u0439\u0431\u043e\u043b", eventDate: "2026-12-27", eventTime: "18:00:00",
    price: 150, address: "PC Pískomil", updatedAt: "2026-12-25T20:23:58Z" };
  it("uses the existing public event JPEG, no new media asset", async () => {
    const card = await makeActivityPilotCard(validActivity, now);
    expect(card.imageUrl).toContain(PILOT_ACTIVITY_ID);
    expect(card.expiresAt).toBe("2026-12-27T17:00:00.000Z");
    expect(card.caption).toContain("150 Kč");
    expect(card.caption).toContain("18:00");
    expect((await makeActivityPilotCard({...validActivity,updatedAt:"new"},now)).fingerprint).not.toEqual(card.fingerprint);
  });
  it.each([{visibility:"invite"},{visibility:"private"},{price:200},{eventTime:"20:00:00"},{eventId:"other"}])("rejects changed or private activity %j", async override => {
    await expect(makeActivityPilotCard({...validActivity,...override},now)).rejects.toThrow();
  });
});

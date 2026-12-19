import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCityPostersEventBySlug, loadCityPostersEvents, type CityPostersEventCategory } from "./cityPostersEventRepository";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../../supabase", () => ({ supabase: { rpc } }));

const event = (id: string, vertical: string, subcategory: string | null) => ({
  event_id: id, occurrence_id: id, canonical_slug: id + "-olomouc",
  title: id, vertical, subcategory, starts_at: "2026-12-19T21:00:00Z", hero_media_url: null,
});
const ccc = event("ccc", "city_special", "offer");
const festival = event("market", "city_special", null);
const shanta = event("shanta", "nightlife", "nightlife");
const miniKino = event("mini-kino", "cinema", "promotion");

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (name: string, args: { p_vertical: string }) =>
    name === "city_posters_event_by_slug"
      ? { data: null, error: { code: "PGRST202" } }
      : { error: null, data: [ccc, festival, shanta, miniKino].filter(row => row.vertical === args.p_vertical) },
  );
});
describe("city posters event/offer separation", () => {
  it.each(["events", "all", "city_special"] as CityPostersEventCategory[])(
    "filters offers from %s without losing regular city events",
    async (category) => {
      const rows = await loadCityPostersEvents({ cityId: "olomouc", category, language: "ru", timeFilter: "upcoming", query: "" });
      expect(rows.map(row => row.event_id)).toEqual(category === "city_special" ? ["market"] : ["market", "shanta"]);
    },
  );

  it("preserves the existing exact-link fallback when the exact RPC is unavailable", async () => {
    expect(await loadCityPostersEventBySlug("ccc-olomouc", "ru")).toMatchObject({ event_id: "ccc" });
  });
});

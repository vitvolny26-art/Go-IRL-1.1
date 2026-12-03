import { afterEach, describe, expect, it, vi } from "vitest";
import { publishCityPosterEvent } from "../../supabase/functions/telegramEventSupergroup/cityPostersPublication.ts";

const eventId = "f1eeeeee-0000-4000-8000-000000000001";
const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0xd9]);
type Options = { city?: string; title?: string; subtype?: string; existing?: boolean };

function fixture(options: Options = {}) {
  const city = options.city ?? "olomouc";
  const subtype = options.subtype ?? "ice_hockey";
  const title = options.title ?? "HC Olomouc – HC Sparta Praha";
  const write = vi.fn();
  const telegramApi = vi.fn(async () => ({ message_id: 320 }));
  const occur = {
    starts_at: "2099-12-18T17:00:00Z", ends_at: "2099-12-18T19:00:00Z",
    timezone: "Europe/Prague", occurrence_url: "https://example.test/fixture",
    venue_id: "venue", status: "scheduled",
  };
  const rows: Record<string, unknown> = {
    city_posters_events: { id: eventId, city_id: city, canonical_slug: "fixture-olomouc", status: "published", vertical: "sport", subcategory: subtype, hero_media_url: null, metadata: {telegram_topic_kind: "auto"} },
    city_posters_event_translations: [{ language: "cs", title, description: "" }, { language: "ru", title: "Тестовый матч", description: "" }],
    city_posters_occurrences: occur,
    city_posters_venues: { canonical_name: "Zimní stadion Olomouc", address: "Olomouc" },
    city_posters_telegram_publications: options.existing ? { telegram_chat_id: -1004451765209, telegram_message_id: 321, deleted_at: null } : null,
  };
  const db = { from(table: string) {
    const data = rows[table];
    const query = {
      select: () => query, eq: () => query, in: () => query, or: () => query,
      order: () => query, limit: () => query,
      maybeSingle: async () => ({ data, error: null }),
      then: (next: (value: { data: unknown; error: null }) => unknown) => Promise.resolve({ data, error: null }).then(next),
      upsert: async (value: unknown) => { write(value); return { data: null, error: null }; },
    };
    return query;
  }};
  const run = () => publishCityPosterEvent({
    eventId, language: "ru", telegramApi: telegramApi as unknown as Parameters<typeof publishCityPosterEvent>[0]["telegramApi"],
    supabase: db as unknown as Parameters<typeof publishCityPosterEvent>[0]["supabase"],
  });
  return { write, telegramApi, run };
}

afterEach(() => vi.unstubAllGlobals());

describe("AFISHI022 guarded Olomouc sport photos", () => {
  it.each([
    ["ice_hockey","HC Olomouc – HC Sparta Praha"],
    ["football","SK Sigma Olomouc – SK Artis Brno"],
  ])("uploads a new %s match with exact buttons and sport thread", async (subtype,title) => {
    const fakeFetch=vi.fn(async () => new Response(bytes,{headers:{"content-type":"image/jpeg"}}));
    vi.stubGlobal("fetch",fakeFetch);
    const f=fixture({subtype,title});
    expect(await f.run()).toMatchObject({published:true,reused:false});
    expect(fakeFetch).toHaveBeenCalledOnce();
    expect((fakeFetch.mock.calls as unknown as string[][])[0][0]).toContain("mode=city-posters-sport");
    const calls=f.telegramApi.mock.calls as unknown as Array<[string,FormData]>;
    expect(calls.map(x=>x[0])).toEqual(["sendPhoto","editMessageReplyMarkup"]);
    const body=calls[0][1];
    expect(body.get("message_thread_id")).toBe("5");
    expect(body.get("photo")).toBeInstanceOf(Blob);
    expect(body.get("caption")).toContain("Тестовый матч");
    const keyboard=JSON.parse(String(body.get("reply_markup")));
    expect(keyboard.inline_keyboard[0][0]).toMatchObject({text:"Подробнее",url:expect.stringContaining("city-poster-fixture-olomouc")});
    expect(keyboard.inline_keyboard[0][1]).toEqual({text:"Хочу пойти",callback_data:"cpplan:"+eventId});
    expect(f.write).toHaveBeenCalledOnce();
  });
  it("fails closed without a usable image", async () => {
    vi.stubGlobal("fetch",vi.fn(async () => new Response("wrong bytes",{headers:{"content-type":"image/jpeg"}})));
    const f=fixture();
    await expect(f.run()).rejects.toThrow("city_poster_sport_jpeg_invalid");
    expect(f.telegramApi).not.toHaveBeenCalled();expect(f.write).not.toHaveBeenCalled();
  });
  it("does not produce a text post if a crest is missing", async () => {
    const f=fixture({title:"HC Olomouc – Missing Fixture Club"});
    await expect(f.run()).rejects.toThrow("city_poster_sport_emblem_missing");
    expect(f.telegramApi).not.toHaveBeenCalled();expect(f.write).not.toHaveBeenCalled();
  });
  it("does not replace or edit an existing Olomouc match", async () => {
    const f=fixture({existing:true});
    expect(await f.run()).toMatchObject({published:true,reused:true,refreshed:false,photoUnverified:true});
    expect(f.telegramApi).not.toHaveBeenCalled();expect(f.write).not.toHaveBeenCalled();
  });
  it("does not enable the new sports branch in Brno", async () => {
    const fakeFetch=vi.fn();vi.stubGlobal("fetch",fakeFetch);
    const f=fixture({city:"brno"});
    await f.run();
    expect(fakeFetch).not.toHaveBeenCalled();
    const calls=f.telegramApi.mock.calls as unknown as Array<[string,unknown]>;
    expect(calls[0][0]).toBe("sendMessage");
  });
});

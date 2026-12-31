import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCinemaTelegramCaption } from "../api/_shared/cinema-telegram-caption";

vi.mock("../supabase/functions/telegramEventSupergroup/activityJoinCallbackBase.ts", () => ({ resolveTelegramUser: vi.fn() }));
vi.mock("../supabase/functions/telegramEventSupergroup/communicationVerification.ts", () => ({ sendCommunicationVerificationRequests: vi.fn() }));
const publisherModule = "../supabase/functions/telegramEventSupergroup/cityPostersPublication.ts";
const { publishCityPosterEvent }: { publishCityPosterEvent: (args: {
  eventId: string; supabase: SupabaseClient; language?: string;
  telegramApi: <T>(method: string, body?: unknown) => Promise<T>;
}) => Promise<Record<string, unknown>> } = await import(publisherModule);

const title = "Тестовый фильм";
const date = "Премьера 7 января, сеансы пока до 10 января";
const plot = "Герои встречаются в городе. Затем они отправляются в путешествие.";
const long = "Герои отправляются в путешествие и узнают много нового. ".repeat(30);
const base = { title, description: plot, dateRange: "1–10 января", language: "ru" };

describe("KinoAfishi cinema Telegram caption", () => {
  it("preserves an existing short three-part caption and dates", () => {
    const telegramText = [title, plot, date].join("\n\n");
    expect(buildCinemaTelegramCaption({ ...base, telegramText })).toBe(telegramText);
  });
  it("keeps the approved date footer and takes at most two complete sentences from a long override", () => {
    const result = buildCinemaTelegramCaption({ ...base, telegramText: [title, long, date].join("\n\n") });
    expect(result.split("\n\n")).toEqual([title, long.trim().split(". ").slice(0, 2).join(". ") + ".", date]);
    expect(result.length).toBeLessThanOrEqual(350);
  });
  it("keeps long single-sentence truncation at word boundaries without a broken emoji", () => {
    const result = buildCinemaTelegramCaption({ ...base, description: ("🎬 путешествие ").repeat(80) });
    const text = result.split("\n\n")[1];
    expect(text.endsWith("…")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(250);
    expect(text).not.toMatch(/[\uD800-\uDBFF]…$/u);
  });
  it("skips a trailer slogan before the plot instead of publishing only the slogan", () => {
    const result = buildCinemaTelegramCaption({ ...base, description: "ПОДДАЙСЯ. ПОЛНОСТЬЮ. " + long });
    expect(result.split("\n\n")[1]).toMatch(/^Герои/);
    expect(result).not.toContain("ПОДДАЙСЯ");
  });
  it("rejects missing plot text instead of silently publishing an empty synopsis", () => {
    expect(() => buildCinemaTelegramCaption({ ...base, description: "" })).toThrow("synopsis_missing");
  });
  it("uses the selected language and date range rather than a foreign-language override", () => {
    expect(buildCinemaTelegramCaption({ title: "Movie", description: "An adventure begins.", language: "en", dateRange: "1–10 January", telegramText: [title, long, date].join("\n\n") }))
      .toBe("Movie\n\nAn adventure begins.\n\n1–10 January");
  });
  it("falls back on malformed overrides and never copies a long footer", () => {
    expect(buildCinemaTelegramCaption({ ...base, telegramText: [title, plot, long].join("\n\n") }))
      .toBe([title, plot, base.dateRange].join("\n\n"));
  });
  it("budgets the title and dates inside the 350 character total", () => {
    const result = buildCinemaTelegramCaption({ ...base, title: "X".repeat(180), dateRange: "1".repeat(90), description: long });
    expect(result.length).toBeLessThanOrEqual(350);
    expect(result.startsWith("X".repeat(180))).toBe(true);
    expect(result.endsWith("1".repeat(90))).toBe(true);
  });
  it("does not publish an invalid missing or oversized fixed field", () => {
    expect(() => buildCinemaTelegramCaption({ ...base, dateRange: "" })).toThrow("dates_missing");
    expect(() => buildCinemaTelegramCaption({ ...base, title: "X".repeat(351) })).toThrow("fields_too_long");
  });
  it.each(["ru","uk","cs","en","pl","sk"])("caps a %s teaser", language => {
    const result = buildCinemaTelegramCaption({ ...base, language, description: long });
    expect(result.length).toBeLessThanOrEqual(350);
    expect(result.split("\n\n")[1].length).toBeLessThanOrEqual(250);
  });
});

afterEach(() => vi.unstubAllGlobals());

function fixture(vertical = "cinema", subcategory = "movie", dateRangePresent = true, art = true) {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const writes: string[] = [];
  const override = [title, long, date].join("\n\n");
  const eventId = "00000000-0000-4000-8000-000000000001";
  const supabase = { from(table: string) {
    const result = () => ({ error: null, data: table === "city_posters_events"
      ? { id: eventId, city_id: "olomouc", canonical_slug: "cinema-synthetic", status: "published", vertical, subcategory,
          hero_media_url: art ? "https://example.com/image.jpg" : null,
          metadata: { ...(dateRangePresent ? { telegram_text: override, cinemaDaily: { showingFrom: "2099-01-01", showingUntil: "2099-01-10" } } : {}) } }
      : table === "city_posters_event_translations" ? [{ language: "ru", title, description: long }]
      : table === "city_posters_occurrences" ? { starts_at: "2099-01-01T10:00:00Z", ends_at: dateRangePresent ? "2099-01-10T12:00:00Z" : null }
      : null });
    const q = { select() { return q; }, eq() { return q; }, in() { return q; }, or() { return q; }, order() { return q; }, limit() { return q; },
      maybeSingle() { return Promise.resolve(result()); }, then(resolve: (x: ReturnType<typeof result>) => unknown) { return Promise.resolve(result()).then(resolve); },
      upsert() { writes.push(table); return Promise.resolve({ error: null }); } };
    return q;
  } } as unknown as SupabaseClient;
  const telegramApi = async <T>(method: string, body?: unknown): Promise<T> => {
    calls.push({ method, body: body as Record<string, unknown> });
    return { message_id: 1 } as T;
  };
  vi.stubGlobal("Deno", { env: { get: () => undefined } });
  vi.stubGlobal("fetch", () => { throw new Error("unexpected external network call"); });
  return { supabase, telegramApi, eventId, language: "ru", calls, writes, override };
}

describe("actual Telegram publication boundary (mocked DB and bot)", () => {
  it.each([true,false])("caps the outgoing caption/text with artwork=%s, preserves buttons and date", async art => {
    const f = fixture("cinema", "movie", true, art);
    expect(await publishCityPosterEvent(f)).toMatchObject({ published: true, messageId: 1 });
    const method = art ? "sendPhoto" : "sendMessage";
    const request = f.calls.find(x => x.method === method)?.body;
    expect(String(request?.caption ?? request?.text).length).toBeLessThanOrEqual(350);
    expect(String(request?.caption ?? request?.text)).toContain(date);
    expect(request?.reply_markup).toMatchObject({ inline_keyboard: [[{ text: "Подробнее" }, { text: "Хочу пойти" }]] });
    expect(f.writes).toEqual(["city_posters_telegram_publications"]);
  });
  it("leaves non-film events unchanged", async () => {
    const f = fixture("concerts", "music");
    await publishCityPosterEvent(f);
    expect(f.calls[0].body.caption).toBe(f.override);
  });
  it("fails closed before sending when film dates are missing", async () => {
    const f = fixture("cinema", "movie", false);
    await expect(publishCityPosterEvent(f)).rejects.toThrow("dates_missing");
    expect(f.calls).toEqual([]);
    expect(f.writes).toEqual([]);
  });
});

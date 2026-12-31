import { describe, expect, it, vi } from "vitest";
import { handleActivityJoinCallback } from "./activityJoinCallbackBase";
import { botDescriptions, reminderInviteCopy, setBotDescriptions } from "./telegramReminderInvite";
import { handleReminderStart, handleReminderStopCallback, parseReminderStart } from "./telegramReminderStart";

type Button = { text: string; url?: string; callback_data?: string };
type Body = {
  url?: string;
  chat_id?: number;
  text?: string;
  caption?: string;
  ephemeral_message_parameters?: { receiver_user_id: number };
  reply_markup?: { inline_keyboard: Button[][] };
};
type Send = (method: string, body?: Body) => Promise<boolean>;

const eventId = "11111111-1111-4111-8111-111111111111";
const now = new Date("2027-01-01T10:00:00Z");
const activity = {
  id: eventId, title_ru: "Волейбол", title_cs: "Volejbal", event_date: "2027-01-03", event_time: "14:00:00",
  address: "Olomouc", capacity: 10, visibility: "public", series_occurrence_status: null,
};

const fakeSupabase = (mode: unknown, joined = false) => {
  const rpc = vi.fn(async () => mode instanceof Error ? { data: null, error: mode } : { data: mode, error: null });
  const rows: Record<string, unknown> = {
    user_provider_identities: { user_key: "user:1", status: "active" },
    app_users: { user_key: "user:1", status: "active", language_code: "ru" },
    activities: activity,
    activity_members: joined ? { status: "joined" } : null,
  };
  const from = (table: string) => {
    const result = { data: rows[table] ?? null, error: null, count: 0 };
    const query: unknown = new Proxy({}, {
      get: (_target, key) => key === "then"
        ? (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve)
        : () => query,
    });
    return query;
  };
  return { client: { from, rpc } as never, rpc };
};

const pressJoin = async (mode: unknown, options: { joined?: boolean; chatType?: string; message?: object; action?: string; inline?: boolean; failUrl?: boolean } = {}) => {
  const { client, rpc } = fakeSupabase(mode, options.joined);
  const calls: Array<{ method: string; body: Body }> = [];
  const telegramApi = (async (method: string, body: Body = {}) => {
    calls.push({ method, body });
    if (options.failUrl && body.url) throw new Error("refused");
    return true;
  }) as never;
  await handleActivityJoinCallback({
    supabase: client, telegramApi, now,
    callbackQuery: {
      id: "cb", data: `${options.action || "join"}:${eventId}`, from: { id: 1001, first_name: "A", language_code: "ru" },
      ...(options.inline ? { inline_message_id: "shared" } : { message: {
        chat: { id: -100, type: options.chatType || "supergroup" }, message_id: 5, message_thread_id: 7, is_topic_message: true,
        ...(options.message || { photo: [{ file_id: "photo" }] }),
      } }),
    } as never,
  });
  return { rpc, calls, reply: calls.find((call) => call.method !== "answerCallbackQuery") };
};
const buttons = (body: Body | undefined) => body?.reply_markup?.inline_keyboard.flat() || [];

describe("reminder invitation after joining in a group", () => {
  it("asks for the reminder first and links the button to Start", async () => {
    const { rpc, reply } = await pressJoin("ask");
    expect(rpc).toHaveBeenCalledWith("go_irl_note_telegram_group_join", {
      p_user_key: "user:1", p_activity_id: eventId, p_chat_id: -100, p_thread_id: 7,
    });
    expect(reply?.method).toBe("sendPhoto");
    expect(reply?.body.ephemeral_message_parameters?.receiver_user_id).toBe(1001);
    expect(reply?.body.caption).toContain("Напомнить за 3 часа");
    expect(buttons(reply?.body)[0]).toEqual({ text: "🔔 Да, напомнить", url: `https://t.me/GOirl_bot?start=remind_${eventId}` });
    expect(buttons(reply?.body)).toHaveLength(3);
  });

  it("only confirms when reminders already work and shrinks to a bell after three invitations", async () => {
    const on = await pressJoin("on", { joined: true });
    expect(on.reply?.body.caption).toContain("Напомню за 3 часа");
    expect(buttons(on.reply?.body)).toHaveLength(2);
    const quiet = await pressJoin("quiet");
    expect(quiet.reply?.body.caption).not.toContain("Напомнить за 3 часа");
    expect(buttons(quiet.reply?.body)[0].text).toBe("🔔");
  });

  it("keeps the previous answer when the invitation is off or fails", async () => {
    for (const mode of ["off", null, new Error("down")]) {
      const { reply } = await pressJoin(mode);
      expect(reply?.method).toBe("sendPhoto");
      expect(buttons(reply?.body).map((button) => button.text)).toEqual(["Подробнее", "Покинуть"]);
    }
    expect((await pressJoin("ask", { chatType: "private" })).rpc).not.toHaveBeenCalled();
  });

  it("opens the bot from a card shared from the app, where no private answer is possible", async () => {
    const { rpc, calls } = await pressJoin("ask", { inline: true });
    expect(rpc).toHaveBeenCalledWith("go_irl_note_telegram_group_join", {
      p_user_key: "user:1", p_activity_id: eventId, p_chat_id: null, p_thread_id: null,
    });
    expect(calls).toEqual([{ method: "answerCallbackQuery", body: {
      callback_query_id: "cb", url: `https://t.me/GOirl_bot?start=remind_${eventId}`,
    } }]);
  });

  it("keeps the short confirmation on a shared card when there is nothing to ask", async () => {
    for (const mode of ["quiet", "off"]) {
      expect((await pressJoin(mode, { inline: true })).calls).toMatchObject([{ body: { text: "✅ Вы участвуете." } }]);
    }
    expect((await pressJoin("on", { inline: true })).calls[0].body.text).toContain("Напомню за 3 часа");
    const refused = await pressJoin("ask", { inline: true, failUrl: true });
    expect(refused.calls[1].body.text).toBe("✅ Вы участвуете.");
  });

  it("answers inside the text reminder when the person cannot come", async () => {
    const { reply, rpc } = await pressJoin("ask", { action: "leave", joined: true, message: { text: "🔔", ephemeral_message_id: 9 } });
    expect(reply?.method).toBe("editEphemeralMessageText");
    expect(reply?.body.text).toContain("Вы больше не участвуете");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("hints about the Start button", () => {
  it("explains Start in the group and in the empty bot chat, in every language", () => {
    for (const text of Object.values(reminderInviteCopy)) expect(text.ask).toMatch(/👉 (?!.*(Старт|Start))/);
    for (const text of Object.values(botDescriptions)) {
      expect(text).toMatch(/^(?!.*(Старт|Start)).*👇/);
      expect(text.length).toBeLessThanOrEqual(512);
    }
  });

  it("returns the previous descriptions and changes nothing in a dry run", async () => {
    const send = vi.fn(async (method: string) => method === "getMyDescription" ? { description: "old" } : true);
    expect(await setBotDescriptions(send as never, true)).toMatchObject({ updated: false, previous: { default: "old", ru: "old" } });
    expect(send).not.toHaveBeenCalledWith("setMyDescription", expect.anything());
    await setBotDescriptions(send as never);
    expect(send).toHaveBeenCalledWith("setMyDescription", { language_code: "", description: botDescriptions.ru });
    expect(send.mock.calls.filter(([method]) => method === "setMyDescription")).toHaveLength(7);
  });
});

describe("Start after the invitation", () => {
  const message = { text: `/start remind_${eventId}`, chat: { id: 1001, type: "private" }, from: { id: 1001, language_code: "ru" } };
  const start = async (data: unknown, overrides = {}) => {
    const { client, rpc } = fakeSupabase(data);
    const telegramApi = vi.fn<Send>(async () => true);
    const result = await handleReminderStart({ supabase: client, telegramApi: telegramApi as never, message: { ...message, ...overrides }, now });
    return { result, rpc, telegramApi };
  };

  it("takes Start as the permission and names the event", async () => {
    const { telegramApi, rpc } = await start({ result: "enabled", language: "ru", event: {
      activityId: eventId, titleRu: "Волейбол", titleCs: null, date: "2027-01-03", time: "14:00", willRemind: true,
    } });
    expect(rpc).toHaveBeenCalledWith("go_irl_start_telegram_reminders", { p_telegram_user_id: "1001", p_activity_id: eventId });
    const body = telegramApi.mock.calls[0][1]!;
    expect(body.chat_id).toBe(1001);
    expect(body.text).toMatch(/^✅ Вы участвуете\.\n🔔 Готово! Напомню за 3 часа:\nВолейбол · .*14:00/);
    expect(buttons(body).map((button) => button.text)).toEqual(["Открыть событие", "Не напоминать"]);
  });

  it("promises no reminder that will not come", async () => {
    const { telegramApi } = await start({ result: "unknown_user" });
    expect(telegramApi.mock.calls[0][1]!.text).toContain("Сначала запишитесь");
    expect(buttons(telegramApi.mock.calls[0][1])).toHaveLength(1);
  });

  it("ignores a plain Start, group chats and binding tokens", async () => {
    expect(parseReminderStart("/start")).toBeNull();
    expect(parseReminderStart("/start abcdefghijklmnopqrstuvwxyz")).toBeNull();
    const group = await start({ result: "enabled" }, { chat: { id: -100, type: "supergroup" } });
    expect(group.result).toEqual({ handled: false });
    expect(group.rpc).not.toHaveBeenCalled();
  });

  it("turns reminders off with one tap", async () => {
    const { client } = fakeSupabase(true);
    const telegramApi = vi.fn<Send>(async () => true);
    await handleReminderStopCallback({ supabase: client, telegramApi: telegramApi as never, callbackQuery: { id: "cb", data: "remindstop", from: { id: 1001, language_code: "ru" } } });
    expect(telegramApi.mock.calls[0][1]!.text).toContain("Напоминания выключены");
  });
});

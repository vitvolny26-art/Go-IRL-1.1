import { describe, expect, it, vi } from "vitest";
import { buildGroupReminder, runGroupEventReminders } from "./group-event-reminders";

const row = {
  telegram_user_id: "1001", chat_id: -100, thread_id: 7, activity_id: "11111111-1111-4111-8111-111111111111",
  title_ru: "Волейбол", title_cs: "Volejbal", event_time: "14:00", address: "Olomouc", language_code: "ru",
};

describe("group event reminder", () => {
  it("is visible only to the person who joined", () => {
    const message = buildGroupReminder(row);
    expect(message).toMatchObject({ chat_id: -100, message_thread_id: 7, ephemeral_message_parameters: { receiver_user_id: 1001 } });
    expect(message.text).toContain("Волейбол · 14:00");
    expect(message.reply_markup.inline_keyboard.flat()).toEqual([
      { text: "🔔 Да, в личку", url: `https://t.me/GOirl_bot?start=remind_${row.activity_id}` },
      { text: "Не приду", callback_data: `leave:${row.activity_id}` },
    ]);
    expect(buildGroupReminder({ ...row, thread_id: null, language_code: "cs-CZ" })).not.toHaveProperty("message_thread_id");
  });

  it("goes on after a refused message and does not repeat it", async () => {
    const client = { rpc: vi.fn(async () => ({ data: [row, { ...row, telegram_user_id: "1002" }], error: null })) };
    const send = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ description: "not enough rights" }), { status: 400 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    expect(await runGroupEventReminders(client as never, "token", send as never)).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

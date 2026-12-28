import { describe, expect, it } from "vitest";
import { appendTelegramPostShareButton, buildTelegramBeautyCard, buildTelegramEventCard } from "./telegram-event-card";

const input = {
  eventId: "3b172dd9-d5e2-4328-86a4-d4107a6359fc",
  title: "Волейбол <вечером>",
  activity: "Волейбол",
  date: "19 июл.",
  eventDate: "2026-07-19",
  time: "16:30",
  address: "ZŠ Demlova & park",
  participants: 3,
  capacity: 8,
  icon: "🏐",
  inviteUrl: "https://t.me/GOirl_bot?startapp=3b172dd9-d5e2-4328-86a4-d4107a6359fc",
  mapUrl: "https://mapy.cz/zakladni?q=Z%C5%A0%20Demlova",
  city: "Оломоуц",
  durationMinutes: 90,
  price: 0,
  level: "Любитель",
  format: "Любительский",
  environment: "На улице",
  language: "ru" as const,
};

const expectedButtons = [
  { text: "Подробнее", url: input.inviteUrl },
  { text: "Участвовать", callback_data: `join:${input.eventId}` },
];

const buttonCopy = {
  ru: ["Подробнее", "Участвовать"],
  uk: ["Докладніше", "Приєднатися"],
  cs: ["Podrobnosti", "Zúčastnit se"],
  en: ["Details", "Participate"],
  pl: ["Szczegóły", "Weź udział"],
  sk: ["Podrobnosti", "Zúčastniť sa"],
} as const;

const shareCopy = {
  ru: "Поделиться событием",
  uk: "Поділитися подією",
  cs: "Sdílet událost",
  en: "Share event",
  pl: "Udostępnij wydarzenie",
  sk: "Zdieľať udalosť",
} as const;

describe("buildTelegramEventCard", () => {
  it("builds an editable Activity caption with Details and Participate buttons", () => {
    const imageUrl = "https://go-irl.fun/api/meta/event-preview?alias=Vol260816_a&language=ru&format=image&v=14";
    const result = buildTelegramEventCard(input, imageUrl);

    expect(result.type).toBe("photo");
    expect(result.id).toBe(input.eventId);
    expect(result.photo_url).toBe(imageUrl);
    expect(result.caption).toContain(input.title);
    expect(result.caption).toContain("19 июл. · 16:30");
    expect(result.caption).toContain(input.address);
    expect(result.reply_markup.inline_keyboard[0]).toEqual(expectedButtons);
  });

  it("localizes Activity share buttons in all six supported languages", () => {
    for (const [language, [details, join]] of Object.entries(buttonCopy)) {
      const result = buildTelegramEventCard({
        ...input,
        language: language as keyof typeof buttonCopy,
      }, "https://example.com/card.jpg");
      expect(result.reply_markup.inline_keyboard[0]).toEqual([
        { text: details, url: input.inviteUrl },
        { text: join, callback_data: `join:${input.eventId}` },
      ]);
    }
  });

  it("adds localized Share event action only when city publication appends it", () => {
    for (const [language, label] of Object.entries(shareCopy)) {
      const card = buildTelegramEventCard({ ...input, language: language as keyof typeof shareCopy }, "https://example.com/card.jpg");
      const markup = appendTelegramPostShareButton(card.reply_markup, language as keyof typeof shareCopy, "https://t.me/GoIRL_Olomouc/123");
      expect(markup.inline_keyboard[0]).toEqual(card.reply_markup.inline_keyboard[0]);
      expect(markup.inline_keyboard[1]).toEqual([{
        text: label,
        url: "https://t.me/share/url?url=https%3A%2F%2Ft.me%2FGoIRL_Olomouc%2F123",
      }]);
    }
  });

  it("builds a 1080x900 Beauty photo with one profile button and no duplicated text", () => {
    const imageUrl = "https://go-irl.fun/api/meta/event-preview?slug=beauty-test&language=ru&format=image&v=14";
    const result = buildTelegramBeautyCard({
      ...input,
      activity: "Studio Vita",
      title: "Маникюр с гель-лаком",
      inviteUrl: "https://t.me/GOirl_bot?startapp=beauty-test",
    }, imageUrl);

    expect(result.type).toBe("photo");
    expect(result.photo_width).toBe(1080);
    expect(result.photo_height).toBe(900);
    expect(result.caption).toBe("");
    expect(result.title).toBe("Studio Vita");
    expect(result.description).toBe("Маникюр с гель-лаком");
    expect(result.id).toMatch(/-ru-v2$/);
    expect(result.photo_url).toBe(imageUrl);
    expect(result.thumbnail_url).toBe(imageUrl);
    expect(result.reply_markup.inline_keyboard).toEqual([[{
      text: "Открыть профиль",
      url: "https://t.me/GOirl_bot?startapp=beauty-test",
    }]]);
  });

  it("does not build a calendar action from the localized compact date", () => {
    const result = buildTelegramEventCard({ ...input, eventDate: "" }, "https://example.com/card.jpg");
    expect(result.caption).toContain(input.title);
    expect(result.caption).toContain("19 июл. · 16:30");
    expect(result.reply_markup.inline_keyboard[0]).toEqual(expectedButtons);
  });

  it("does not expose a calendar CTA even when the event crosses into the next day", () => {
    const result = buildTelegramEventCard({
      ...input,
      eventDate: "2026-10-24",
      time: "23:30",
      durationMinutes: 90,
    }, "https://example.com/card.jpg");
    expect(result.reply_markup.inline_keyboard[0]).toEqual(expectedButtons);
  });
});

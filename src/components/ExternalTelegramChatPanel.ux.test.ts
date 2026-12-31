import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { eventPanelsCopy } from "../eventPanelsCopy";
import panelSource from "./ExternalTelegramChatPanel.tsx?raw";

const panelCss = readFileSync(new URL("./external-telegram-chat.css", import.meta.url), "utf8");

describe("external Telegram chat UX", () => {
  it("offers organizer Chat, Topic and existing Telegram chat picker actions", () => {
    expect(panelSource).toContain("external-telegram-channel-setup");
    expect(panelSource).toContain("activityChatExists");
    expect(panelSource).toContain("onCreateActivityChat");
    expect(panelSource).toContain("!link?.topicUrl");
    expect(panelSource).toContain("organizerChannelCopy");
    expect(panelSource).not.toContain("Привязать существующий чат");
    expect(panelSource).toContain("prepareEventChatPicker(activity.id)");
    expect(panelSource).toContain("requestTelegramChat(picker.preparedButtonId)");
    expect(panelSource).toContain("organizerCopy.chooseChat");
    expect(panelSource).toContain("copy.openTopic");
    expect(panelSource).toContain("copy.joinGroup");
  });

  it("shows one primary Telegram destination and only exposes delete after a topic exists", () => {
    expect(panelSource).toContain("{link.topicUrl ? (");
    expect(panelSource).toContain("isOrganizer && link.topicUrl");
    expect(panelSource).not.toContain("Открыть Telegram-чат");
  });

  it("preserves existing event Telegram access rules without exposing missing-channel setup to participants", () => {
    expect(panelSource).toContain("membershipStatus");
    expect(panelSource).toContain("canAccessExternalTelegramChat");
    expect(panelSource).not.toContain("Организатор ещё не создал Telegram-тему события");
  });

  it("does not restore manual URL entry or the legacy startgroup/admin binding controls", () => {
    expect(panelSource).not.toContain('placeholder="https://t.me/');
    expect(panelSource).not.toContain("saveSharedEventTelegramChatLink");
    expect(panelSource).not.toContain("Диагностика webhook");
    expect(panelSource).not.toContain("Настроить webhook");
    expect(panelSource).not.toContain("createEventSupergroupBinding");
  });

  it("surfaces only allowlisted Telegram topic diagnostic codes", () => {
    expect(panelSource).toContain("safeTopicErrorCodes");
    expect(panelSource).toContain("trusted_auth_required");
    expect(panelSource).toContain("telegram_get_chat_failed");
    expect(panelSource).toContain("telegram_create_chat_invite_link_failed");
    expect(panelSource).toContain("telegram_create_forum_topic_failed");
    expect(panelSource).toContain("topicErrorMessage(error, copy)");
  });

  it("states the 24-hour boundary in plain words", () => {
    expect(panelSource).toContain("copy.topicNote");
    for (const copy of Object.values(eventPanelsCopy)) {
      expect(copy.telegram.topicNote).toContain("24");
      expect(copy.telegram.topicNote).not.toContain("worker");
    }
  });

  it("localizes the public city chat CTA for all six UI languages and follows UI-language changes", () => {
    expect(panelSource).toContain("Record<UiLanguage, PublicCityChatCopy>");
    for (const language of ["ru", "uk", "cs", "en", "pl", "sk"]) {
      expect(panelSource).toContain(`${language}: {`);
    }
    expect(panelSource).toContain("getStoredUiLanguage(appLanguage)");
    expect(panelSource).toContain("uiLanguageChangedEvent");
    expect(panelSource).toContain("city.name[uiLanguage]");
    expect(panelSource).toContain("cityChatCopy.button(cityDisplayName)");
    expect(panelSource).toContain("cityChatCopy.description(cityDisplayName)");
  });

  it("localizes organizer Chat and Topic setup actions for all six UI languages", () => {
    expect(panelSource).toContain("Record<UiLanguage");
    expect(panelSource).toContain("organizerCopy.chat");
    expect(panelSource).toContain("organizerCopy.topic");
    expect(panelSource).toContain("organizerCopy.chooseChat");
    expect(panelSource).toContain("organizerCopy.setupNote");
  });

  it("renders the city chat CTA at full panel width for participants and organizers", () => {
    expect(panelSource).toContain('className="external-telegram-chat-actions external-telegram-chat-actions--public-city"');
    expect(panelCss).toContain(".external-telegram-chat-actions--public-city");
    expect(panelCss).toContain("width: 100%");
  });

  it("links public events to the configured city Telegram community", () => {
    expect(panelSource).toContain("city.telegramCommunity?.url");
    expect(panelSource).toContain("openExternalTelegramChat(cityCommunityUrl)");
  });
});

describe("Activ002 existing Telegram chat confirmation", () => {
  it("waits for a fresh verified server binding for the selected activity", () => {
    const start = panelSource.indexOf("const chooseChat = async");
    const end = panelSource.indexOf("const remove = async", start);
    const block = panelSource.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(block).toContain("const previous = await loadSharedEventTelegramChatLink(activity.id)");
    expect(block).toContain("prepareEventChatPicker(activity.id)");
    expect(block).toContain("if (!selected || !isCurrent()) return");
    expect(block).toContain("attempt < 12");
    expect(block).toContain("const next = await loadSharedEventTelegramChatLink(activity.id)");
    expect(block).toContain('next?.verificationState === "verified"');
    expect(block).toContain("next.boundAt !== previous?.boundAt");
    expect(block).toContain("setLink(next)");
    expect(block).toContain("сохранение пока не подтверждено");
    expect(block).not.toContain("setLink(null)");
    expect(block).not.toContain("removeSharedEventTelegramChatLink");
  });

  it("reports allowlisted picker errors without exposing raw server text", () => {
    expect(panelSource).toContain("safePickerErrorCodes.has(code)");
    expect(panelSource).toContain('code === "organizer_required"');
    expect(panelSource).toContain('code === "telegram_chat_picker_unsupported"');
    expect(panelSource).toContain("pickerErrorMessage(error)");
    expect(panelSource).toContain("pickerGeneration.current += 1");
  });
});

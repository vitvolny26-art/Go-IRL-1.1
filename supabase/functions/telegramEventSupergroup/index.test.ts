import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const readWebhookSource = () => [
  readFileSync(new URL("./legacy.ts", import.meta.url), "utf8"),
  readFileSync(new URL("./index.ts", import.meta.url), "utf8"),
].join("\n");

const readCommunicationVerificationSource = () =>
  readFileSync(new URL("./communicationVerification.ts", import.meta.url), "utf8");

describe("telegramEventSupergroup create_binding", () => {
  it("does not call Telegram webhook setup during organizer handshake", () => {
    const source = readWebhookSource();
    const tokenCreation = source.indexOf("const bindingToken = base64UrlEncode");
    const bindingResponse = source.indexOf("startGroupUrl:", tokenCreation);

    expect(tokenCreation).toBeGreaterThan(-1);
    expect(bindingResponse).toBeGreaterThan(tokenCreation);

    const createBindingHandshake = source.slice(tokenCreation, bindingResponse);
    expect(createBindingHandshake).not.toContain("ensureTelegramWebhook");
    expect(createBindingHandshake).not.toContain("getWebhookInfo");
    expect(createBindingHandshake).not.toContain("setWebhook");
  });

describe("telegramEventSupergroup native existing-chat picker", () => {
  it("prepares a Telegram picker without requiring organizer admin rights and binds chat_shared by request id", () => {
    const source = readWebhookSource();

    expect(source).toContain('new Set(["create_binding", "create_topic", "prepare_chat_picker", "publish_city_activity", "get_webhook_info", "set_webhook"])');
    const prepareStart = source.indexOf('if (body.action === "prepare_chat_picker")');
    const createTopicStart = source.indexOf('if (body.action === "create_topic")', prepareStart);
    expect(prepareStart).toBeGreaterThan(-1);
    expect(createTopicStart).toBeGreaterThan(prepareStart);
    const prepareBlock = source.slice(prepareStart, createTopicStart);
    expect(prepareBlock).toContain('telegramApi<{ id: string }>(botToken, "savePreparedKeyboardButton"');
    expect(prepareBlock).toContain("chat_is_channel: false");
    expect(prepareBlock).toContain("request_title: true");
    expect(prepareBlock).toContain("request_username: true");
    expect(prepareBlock).not.toContain("user_administrator_rights");
    expect(prepareBlock).not.toContain("bot_administrator_rights");

    const pickerWebhookStart = source.indexOf("if (sharedChat && senderTelegramId");
    const legacyStart = source.indexOf("const token = parseBindingToken", pickerWebhookStart);
    expect(pickerWebhookStart).toBeGreaterThan(-1);
    expect(legacyStart).toBeGreaterThan(pickerWebhookStart);
    const pickerWebhookBlock = source.slice(pickerWebhookStart, legacyStart);
    expect(pickerWebhookBlock).toContain("pickerBindingTokenHash(senderTelegramId, requestId)");
    expect(pickerWebhookBlock).toContain('telegram_chat_id: selectedChatId');
    expect(pickerWebhookBlock).toContain('telegram_chat_type: selectedChatType');
    expect(pickerWebhookBlock).not.toContain("getChatMember");
    expect(pickerWebhookBlock).not.toContain("organizer_not_admin");
  });
});
});

describe("telegramEventSupergroup webhook diagnostic", () => {
  it("requires organizer auth and returns only sanitized Telegram webhook metadata", () => {
    const source = readWebhookSource();
    const organizerCheck = source.indexOf('return json({ error: "organizer_required" }, 403);');
    const diagnosticStart = source.indexOf('if (body.action === "get_webhook_info")');
    const repairStart = source.indexOf('if (body.action === "set_webhook")', diagnosticStart);

    expect(source).toContain('new Set(["create_binding", "create_topic", "prepare_chat_picker", "publish_city_activity", "get_webhook_info", "set_webhook"])');
    expect(organizerCheck).toBeGreaterThan(-1);
    expect(diagnosticStart).toBeGreaterThan(organizerCheck);
    expect(repairStart).toBeGreaterThan(diagnosticStart);

    const diagnosticBlock = source.slice(diagnosticStart, repairStart);
    expect(diagnosticBlock).toContain('telegramApi<TelegramWebhookInfo>(botToken, "getWebhookInfo")');
    expect(diagnosticBlock).toContain("sanitizeWebhookInfo(webhookInfo, botToken)");
    expect(diagnosticBlock).not.toContain("setWebhook");
    expect(source).toContain('value.replaceAll(botToken, "[REDACTED]")');
    expect(source).toContain("pending_update_count");
    expect(source).toContain("last_error_message");
    expect(source).toContain("allowed_updates");
  });
});

describe("telegramEventSupergroup webhook repair", () => {
  it("uses existing runtime secrets, refuses conflicting URLs, drops stale updates once, and returns sanitized metadata", () => {
    const source = readWebhookSource();
    const organizerCheck = source.indexOf('return json({ error: "organizer_required" }, 403);');
    const repairStart = source.indexOf('if (body.action === "set_webhook")');
    const tokenCreation = source.indexOf("const bindingToken = base64UrlEncode", repairStart);

    expect(organizerCheck).toBeGreaterThan(-1);
    expect(repairStart).toBeGreaterThan(organizerCheck);
    expect(tokenCreation).toBeGreaterThan(repairStart);

    const repairBlock = source.slice(repairStart, tokenCreation);
    expect(repairBlock).toContain('`${supabaseUrl.replace(/\\/+$/, "")}/functions/v1/telegramEventSupergroup`');
    expect(repairBlock).toContain('telegramApi<TelegramWebhookInfo>(botToken, "getWebhookInfo")');
    expect(repairBlock).toContain('if (currentWebhookInfo.url === webhookUrl)');
    expect(repairBlock).toContain('if (currentWebhookInfo.url) throw new Error("telegram_webhook_conflict")');
    expect(repairBlock).toContain('telegramApi<boolean>(botToken, "setWebhook"');
    expect(repairBlock).toContain("url: webhookUrl");
    expect(repairBlock).toContain("secret_token: webhookSecret");
    expect(repairBlock).toContain("drop_pending_updates: true");
    expect(source).toContain('const isValidTelegramWebhookSecret = (value: string) => /^[A-Za-z0-9_-]{1,256}$/.test(value);');
    expect(repairBlock).toContain('return json({ error: "telegram_webhook_secret_invalid_format" }, 500);');
    expect(source).toContain('telegram_description: sanitizeTelegramErrorDescription(error.description)');
    expect(repairBlock).toContain("sanitizeWebhookInfo(webhookInfo, botToken)");
    expect(repairBlock).not.toContain("TELEGRAM_BOT_TOKEN");
    expect(repairBlock).not.toContain("TELEGRAM_WEBHOOK_SECRET");
  });
});

describe("telegramEventSupergroup webhook binding", () => {
  it("falls back to the sender's single pending binding when Telegram drops startgroup payload", () => {
    const source = readWebhookSource();

    expect(source).toContain("resolvePendingBinding");
    expect(source).toContain('parseBareStart(message?.text, botUsername)');
    expect(source).toContain('.eq("requested_by_user_key", senderUserKey)');
    expect(source).toContain('.is("consumed_at", null)');
    expect(source).toContain('.gt("expires_at", new Date().toISOString())');
    expect(source).toContain('return json({ ok: true, rejected: "binding_ambiguous" });');
  });
});

describe("telegramEventSupergroup private start onboarding", () => {
  it("handles private bare /start before group binding and opens the verified Mini App URL", () => {
    const source = readWebhookSource();

    const privateStartHelper = source.indexOf("const handlePrivateStart = async");
    const tokenParser = source.indexOf("const token = parseBindingToken");
    const groupGate = source.indexOf('!["group", "supergroup"].includes(chatType || "")', tokenParser);
    const bindingLookup = source.indexOf("let binding: PendingBinding | null = null", groupGate);

    expect(privateStartHelper).toBeGreaterThan(-1);
    expect(tokenParser).toBeGreaterThan(privateStartHelper);
    expect(groupGate).toBeGreaterThan(tokenParser);
    expect(bindingLookup).toBeGreaterThan(groupGate);

    const privateStartBlock = source.slice(privateStartHelper, tokenParser);
    expect(source).toContain('Deno.env.get("GO_IRL_PUBLIC_ORIGIN") || "https://go-irl.fun"');
    expect(privateStartBlock).toContain("web_app: { url: miniAppUrl }");
    expect(source).toContain('open: "Открыть GO IRL"');
    expect(source).toContain('open: "Otevřít GO IRL"');
    expect(source).toContain('open: "Open GO IRL"');
    expect(privateStartBlock).not.toContain("startgroup");

    const privateStartRoute = source.slice(tokenParser, groupGate);
    expect(privateStartRoute).toContain('chatType === "private"');
    expect(privateStartRoute).toContain("await handlePrivateStart");
    expect(privateStartRoute).toContain("return json({ ok: true, privateStart });");
  });

  it("uses existing communication verification dispatch without granting consent on /start", () => {
    const source = readWebhookSource();
    const communicationVerification = readCommunicationVerificationSource();
    const helperStart = source.indexOf("const handlePrivateStart = async");
    const helperEnd = source.indexOf("const pickerBindingTokenHash", helperStart);
    expect(helperStart).toBeGreaterThan(-1);
    expect(helperEnd).toBeGreaterThan(helperStart);

    const helper = source.slice(helperStart, helperEnd);
    expect(helper).toContain('sendCommunicationVerificationRequests({');
    expect(helper).toContain('userKeys: [userKey]');
    expect(helper).toContain('skipped: "identity_missing"');
    expect(helper).not.toContain("go_irl_update_communication_route");
    expect(helper).not.toContain("consented_at:");

    expect(communicationVerification).toContain('if (isExecutable(route))');
    expect(communicationVerification).toContain('status: "already_verified"');
  });
});

describe("telegramEventSupergroup city publication proxy diagnostics", () => {
  it("persists bounded HTTP and network failures without changing proxy responses", () => {
    const source = readWebhookSource();
    const publishStart = source.indexOf('if (activityId && action === "publish_city_activity")');
    const unpinStart = source.indexOf('if (activityId && action === "unpin_city_activity")', publishStart);

    expect(publishStart).toBeGreaterThan(-1);
    expect(unpinStart).toBeGreaterThan(publishStart);

    const publishBlock = source.slice(publishStart, unpinStart);
    expect(source).toContain("const boundedProxyDiagnosticText =");
    expect(source).toContain("const writeCityPublicationProxyFailureAudit =");
    expect(source).toContain('action: "activity.city_telegram_publication_proxy_failed"');
    expect(source).toContain('console.error("city_activity_publish_proxy_audit_failed"');
    expect(publishBlock).toContain("response.clone().text()");
    expect(publishBlock).toContain('kind: "http_response"');
    expect(publishBlock).toContain("status: response.status");
    expect(publishBlock).toContain("response_body: responseBody");
    expect(publishBlock).toContain('kind: "network_exception"');
    expect(publishBlock).toContain("detail: auditDetail");
    expect(publishBlock).toContain("return jsonProxyResponse(response, request)");
    expect(publishBlock).toContain('error: "city_activity_publish_unavailable"');
  });
});

describe("Activ002 selected private Telegram group", () => {
  it("tries to create an invite only when the picker has no usable link, before saving", () => {
    const source = readWebhookSource();
    const start = source.indexOf("if (sharedChat && senderTelegramId");
    const end = source.indexOf("const token = parseBindingToken", start);
    const block = source.slice(start, end);
    const fallback = block.indexOf("if (!chatUrl)");
    const invite = block.indexOf('telegramApi<{ invite_link: string }>(botToken, "createChatInviteLink"');
    const reject = block.indexOf('rejected: "selected_chat_access_required"');
    const save = block.indexOf('.upsert({');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(fallback).toBeGreaterThan(-1);
    expect(invite).toBeGreaterThan(fallback);
    expect(reject).toBeGreaterThan(invite);
    expect(save).toBeGreaterThan(reject);
    expect(block).toContain("chat_id: selectedChatId");
    expect(block).toContain("chatUrl = normalizeTelegramChatUrl(invite.invite_link)");
    expect(block).toContain("activity_id: binding.activity_id");
    expect(block).toContain('onConflict: "activity_id"');
  });
});

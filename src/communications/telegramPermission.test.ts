import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleTelegramCommunicationVerification } from "../../api/communications/telegram-verification";
import { requestTelegramCommunicationVerification } from "./repository";
import { enableTelegramNotifications } from "./telegramPermission";

vi.mock("./repository", () => ({ requestTelegramCommunicationVerification: vi.fn() }));
const verification = vi.mocked(requestTelegramCommunicationVerification);

describe("Telegram permission", () => {
  beforeEach(() => { verification.mockReset().mockResolvedValue({ status: "enabled" }); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  const telegram = (allowed: boolean, supported = true) => vi.stubGlobal("window", { Telegram: { WebApp: {
    initData: "signed",
    isVersionAtLeast: () => supported,
    requestWriteAccess: (callback: (value: boolean) => void) => callback(allowed),
  } } });

  it("contacts the bot only after the person allows it in Telegram", async () => {
    telegram(true);
    expect(await enableTelegramNotifications()).toBe("enabled");
    telegram(false);
    expect(await enableTelegramNotifications()).toBe("unreachable");
    expect(verification).toHaveBeenCalledTimes(1);
  });

  it("skips the dialog in old clients and browsers", async () => {
    telegram(false, false);
    expect(await enableTelegramNotifications()).toBe("enabled");
    vi.stubGlobal("window", {});
    expect(await enableTelegramNotifications()).toBe("enabled");
  });

  const candidate = {
    id: "route", readiness: "candidate", capabilities: ["contact", "inbound"], consent_state: "unknown", health_state: "unknown",
    identity: { id: "identity", provider_user_id: "1", status: "active", consented_at: null },
  };
  const ask = async (route: object | null, options: { telegram?: number; bot?: string } = {}) => {
    vi.stubEnv("SUPABASE_URL", "https://db.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "not-a-real-key");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "not-a-real-token");
    const calls: { url: string; body: unknown }[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.endsWith("go_irl_auth_user_key")) return Response.json("telegram:1");
      if (url.includes("/communication_routes?")) return Response.json(route ? [route] : []);
      if (url.startsWith("https://api.telegram.org/")) return Response.json({}, { status: options.telegram ?? 200 });
      if (url.includes("/functions/v1/")) return Response.json({ results: [{ status: options.bot }] });
      return new Response(null, { status: 204 });
    });
    const response = await handleTelegramCommunicationVerification(new Request("https://go-irl.fun/api", {
      method: "POST", headers: { authorization: "Bearer user" },
    }), fetchImpl as typeof fetch);
    const update = calls.find(({ url }) => url.endsWith("go_irl_update_communication_route"));
    return { status: response.status, body: await response.json() as { status?: string }, update, calls };
  };

  it("opens the route after Telegram accepts the chat", async () => {
    const { status, body, update, calls } = await ask(candidate);
    expect([status, body.status]).toEqual([200, "enabled"]);
    expect(update?.body).toMatchObject({ p_route_id: "route", p_readiness: "ready", p_consent_state: "granted" });
    const probe = calls.findIndex(({ url }) => url.endsWith("/sendChatAction"));
    const consent = calls.findIndex(({ url }) => url.includes("/user_provider_identities?"));
    expect(probe).toBeGreaterThan(-1);
    expect(consent).toBeGreaterThan(probe);
    expect(calls[probe].body).toEqual({ chat_id: 1, action: "typing" });
  });

  it("changes nothing when the bot cannot write or Telegram fails", async () => {
    const blocked = await ask(candidate, { telegram: 403 });
    expect([blocked.status, blocked.update]).toEqual([409, undefined]);
    const broken = await ask(candidate, { telegram: 500 });
    expect([broken.status, broken.update]).toEqual([502, undefined]);
  });

  it("does nothing for a working route and never uses someone else's account", async () => {
    const working = await ask({ ...candidate, readiness: "ready", capabilities: ["outbound", "notification"] });
    expect([working.status, working.update]).toEqual([200, undefined]);
    for (const change of [
      { identity: { ...candidate.identity, provider_user_id: "2" } },
      { consent_state: "denied" },
      { readiness: "disabled" },
    ]) {
      const result = await ask({ ...candidate, ...change }, { bot: "route_unavailable" });
      expect([result.status, result.update]).toEqual([409, undefined]);
      expect(result.calls.some(({ url }) => url.startsWith("https://api.telegram.org/"))).toBe(false);
    }
  });

  it("falls back to the bot when there is no route yet", async () => {
    const result = await ask(null, { bot: "sent" });
    expect([result.status, result.body.status]).toEqual([200, "sent"]);
  });
});

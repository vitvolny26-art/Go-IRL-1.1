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

  const requestStatus = async (status: string) => {
    vi.stubEnv("SUPABASE_URL", "https://invalid.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "not-a-real-key");
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(Response.json("telegram:1"))
      .mockResolvedValueOnce(Response.json({ ok: true, results: [{ status }] }));
    const response = await handleTelegramCommunicationVerification(new Request("https://go-irl.fun/api", {
      method: "POST", headers: { authorization: "Bearer user" },
    }), fetchImpl);
    expect(JSON.parse(String(fetchImpl.mock.calls[1][1].body))).toEqual({
      action: "send_communication_verification_requests", userKeys: ["telegram:1"], confirmedInApp: true,
    });
    return [response.status, (await response.json() as { status?: string }).status];
  };

  it("does not report success when the bot could not write", async () => {
    expect(await requestStatus("verified")).toEqual([200, "enabled"]);
    expect(await requestStatus("already_verified")).toEqual([200, "enabled"]);
    expect(await requestStatus("sent")).toEqual([200, "sent"]);
    expect(await requestStatus("send_failed")).toEqual([409, undefined]);
    expect(await requestStatus("route_unavailable")).toEqual([409, undefined]);
  });
});

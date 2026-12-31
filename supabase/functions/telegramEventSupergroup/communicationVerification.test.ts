import { describe, expect, it, vi } from "vitest";
import { sendCommunicationVerificationRequests } from "./communicationVerification";

const run = async (change: Record<string, unknown>, options: { confirmedInApp?: boolean; reachable?: boolean } = {}) => {
  const rows: Record<string, unknown[]> = {
    communication_routes: [{
      id: "route", user_key: "telegram:1", channel: "telegram", provider_identity_id: "identity",
      readiness: "ready", capabilities: ["contact", "inbound"], consent_state: "granted", health_state: "healthy", ...change,
    }],
    user_provider_identities: [{ id: "identity", user_key: "telegram:1", provider: "telegram", provider_user_id: "1", status: "active", consented_at: null }],
    app_users: [{ user_key: "telegram:1", language_code: "cs" }],
  };
  const rpc = vi.fn().mockResolvedValue({ error: null });
  const from = (table: string) => {
    const query: unknown = new Proxy({}, { get: (_, key) => key === "then"
      ? (done: (value: unknown) => unknown) => Promise.resolve({ data: rows[table], error: null }).then(done)
      : () => query });
    return query;
  };
  const telegramApi = vi.fn(async () => {
    if (options.reachable === false) throw new Error("telegram_403");
    return { message_id: 5 };
  });
  const result = await sendCommunicationVerificationRequests({
    supabase: { from, rpc } as never, telegramApi: telegramApi as never, userKeys: ["telegram:1"], confirmedInApp: options.confirmedInApp,
  });
  return { status: result.results[0].status, rpc, methods: telegramApi.mock.calls.map((call) => (call as unknown[])[0]) };
};

describe("Telegram permission for routes without the right to send", () => {
  it("asks in the bot instead of refusing, and grants nothing by itself", async () => {
    const { status, rpc, methods } = await run({});
    expect(status).toBe("sent");
    expect(methods).toEqual(["sendMessage"]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("confirms at once after the owner allowed it in the app", async () => {
    const { status, rpc, methods } = await run({ readiness: "candidate", consent_state: "unknown" }, { confirmedInApp: true });
    expect(status).toBe("verified");
    expect(methods).toEqual(["sendChatAction", "sendMessage"]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("go_irl_update_communication_route", expect.objectContaining({
      p_route_id: "route", p_readiness: "ready", p_consent_state: "granted",
      p_capabilities: expect.arrayContaining(["outbound", "notification"]),
    }));
  });

  it("grants nothing when the bot cannot write to the person", async () => {
    const { status, rpc } = await run({}, { confirmedInApp: true, reachable: false });
    expect(status).toBe("send_failed");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("leaves disabled routes alone", async () => {
    const { status, methods } = await run({ readiness: "revoked" }, { confirmedInApp: true });
    expect(status).toBe("route_unavailable");
    expect(methods).toEqual([]);
  });
});

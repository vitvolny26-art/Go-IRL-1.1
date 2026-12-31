import { describe, expect, it, vi } from "vitest";
import { ensureBotStartDescription } from "./bot-start-description";

const setup = (data: Record<string, unknown>, failSet = false) => {
  const saved: Array<Record<string, unknown>> = [];
  const actions: boolean[] = [];
  const client = { from: () => ({
    select: () => ({ eq: () => ({ single: async () => ({ data, error: null }) }) }),
    update: (values: Record<string, unknown>) => ({ eq: async () => { saved.push(values); return { error: null }; } }),
  }) };
  const send = vi.fn(async (_url: string, init: { body: string }) => {
    const { dry_run: dryRun } = JSON.parse(init.body) as { dry_run: boolean };
    actions.push(dryRun);
    return new Response(JSON.stringify({ updated: !dryRun, previous: { default: "old" } }), { status: failSet && !dryRun ? 500 : 200 });
  });
  return { saved, actions, send, run: () => ensureBotStartDescription(client as never, "https://x.test", "key", send as never) };
};

describe("bot start description", () => {
  it("saves the old texts, sets the new ones and remembers it", async () => {
    const test = setup({ audience: "everyone", bot_descriptions_previous: null, bot_descriptions_set_at: null });
    expect(await test.run()).toBe("set");
    expect(test.actions).toEqual([true, false]);
    expect(test.saved[0]).toEqual({ bot_descriptions_previous: { default: "old" } });
    expect(test.saved[1]).toHaveProperty("bot_descriptions_set_at");
  });

  it("does nothing when it is done or reminders are not open to everyone", async () => {
    for (const data of [{ audience: "everyone", bot_descriptions_set_at: "2026-12-31" }, { audience: "testers" }]) {
      const test = setup(data);
      expect(await test.run()).toBe("unchanged");
      expect(test.send).not.toHaveBeenCalled();
    }
  });

  it("tries again after a failure and keeps the saved old texts", async () => {
    const test = setup({ audience: "everyone", bot_descriptions_previous: { default: "old" }, bot_descriptions_set_at: null }, true);
    await expect(test.run()).rejects.toThrow("bot_description_failed");
    expect(test.saved).toEqual([]);
  });
});

import { describe, expect, it, vi } from "vitest";

const order = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => {
  const rows = [3, 2, 1].map((number) => ({ id: `m${number}`, created_at: `2027-01-0${number}T10:00:00Z` }));
  const builder: Record<string, unknown> = { limit: async () => ({ data: rows, error: null }) };
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.order = (...args: unknown[]) => { order(...args); return builder; };
  return { getUserKey: () => "user:me", supabase: { from: () => builder } };
});

import { loadActivityChatMessages } from "./activityChatFeature";

describe("event chat messages", () => {
  it("loads the newest messages and shows them oldest first", async () => {
    expect((await loadActivityChatMessages("event")).map((message) => message.id)).toEqual(["m1", "m2", "m3"]);
    expect(order).toHaveBeenCalledWith("created_at", { ascending: false });
  });
});

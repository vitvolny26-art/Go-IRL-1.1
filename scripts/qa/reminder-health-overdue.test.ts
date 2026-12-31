import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { handleReminderRun } from "../../api/reminders/run.js";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const token = "test".repeat(10);

describe("Late delivery check", () => {
  const filters: string[] = [];

  beforeEach(() => {
    filters.length = 0;
    vi.stubEnv("REMINDER_WORKER_SECRET", token);
    vi.stubEnv("REMINDER_WORKER_ENABLED", "true");
    vi.stubEnv("SUPABASE_URL", "https://invalid.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "not-a-real-key");
    const query: unknown = new Proxy({}, {
      get: (_, key) => {
        if (key === "then") {
          return (done: (value: unknown) => unknown) => Promise.resolve({ data: null, count: 0, error: null }).then(done);
        }
        return (value: unknown) => {
          if (key === "or") filters.push(String(value));
          return query;
        };
      },
    });
    vi.mocked(createClient).mockReturnValue({ from: () => query } as unknown as ReturnType<typeof createClient>);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("ignores unreachable recipients and exhausted messages in both queues", async () => {
    const response = await handleReminderRun(new Request("https://go-irl.fun/api/reminders/run", {
      headers: { authorization: `Bearer ${token}` },
    }));
    expect(await response.json()).toMatchObject({ ok: true, oldestDueAgeSeconds: 0 });
    expect(filters.filter((filter) => filter === "routing_outcome.is.null,routing_outcome.not.in.(needs_attention,no_route)")).toHaveLength(2);
    expect(filters.filter((filter) => filter === "status.eq.scheduled,next_attempt_at.not.is.null")).toHaveLength(2);
    expect(filters.filter((filter) => /^next_attempt_at\.is\.null,next_attempt_at\.lte\."[^"]+Z"$/.test(filter))).toHaveLength(2);
  });
});

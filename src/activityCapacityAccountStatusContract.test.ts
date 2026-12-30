import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = source("../supabase/migrations/20261230170000_activity_capacity_and_account_status_guard.sql");
const store = source("./store.ts");

describe("activity capacity and account status guard", () => {
  it("counts joined members under an activity lock on every join path", () => {
    expect(migration).toContain("before insert or update of status, activity_id on public.activity_members");
    expect(migration).toContain("for update;");
    expect(migration).toContain("raise exception 'event_full'");
  });

  it("limits user writes to the language column", () => {
    expect(migration).toContain("revoke update on public.app_users from anon, authenticated");
    expect(migration).toContain("grant update (language_code) on public.app_users to authenticated");
  });

  it("shows a database capacity rejection as a full event", () => {
    expect(store).toContain('if (error?.message === "event_full")');
  });
});

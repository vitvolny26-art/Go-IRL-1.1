import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
describe("Activ020 joined roster access", () => {
  it("requires both viewer and target to be joined to the same event", () => {
    const sql = readFileSync(new URL("../supabase/migrations/20261203140000_activ020_joined_roster_visibility.sql", import.meta.url), "utf8");
    expect(sql).toContain("viewer.activity_id = p_activity_id");
    expect(sql).toContain("viewer.user_key = public.go_irl_request_user_key()");
    expect(sql).toContain("viewer.status = 'joined'");
    expect(sql).toContain("target.activity_id = p_activity_id");
    expect(sql).toContain("target.user_key = p_member_user_key");
    expect(sql).toContain("target.status = 'joined'");
  });
});

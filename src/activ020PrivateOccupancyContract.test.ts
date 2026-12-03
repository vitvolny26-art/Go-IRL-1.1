import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Activ020 private occupancy", () => {
  it("uses an access-checked count of joined members without returning names", () => {
    const sql = readFileSync(new URL("../supabase/migrations/20261203120000_activ020_private_occupancy.sql", import.meta.url), "utf8");
    expect(sql).toContain("returns table(activity_id uuid, joined_count integer)");
    expect(sql).toContain("private.go_irl_can_read_activity(a.id, a.visibility, a.organizer_key)");
    expect(sql).toContain("m.status = 'joined'");
    expect(sql).not.toContain("display_name");
  });
  it("uses aggregate counts for live cards rather than the visible roster", () => {
    const store = readFileSync(new URL("./store.ts", import.meta.url), "utf8");
    expect(store).toContain('supabase.rpc("go_irl_activity_joined_counts"');
    expect(store).toContain("mapActivity(row, visibleMembers, joinedCounts.get(row.id))");
    expect(store).toContain("participants: joinedCount ??");
    expect(store).toContain("Activity occupancy unavailable");
  });
});

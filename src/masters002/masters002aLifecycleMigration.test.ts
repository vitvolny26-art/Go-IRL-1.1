import { describe, expect, it } from "vitest";
import migration from "../../supabase/migrations/20261227123000_masters002a_owner_dispatch_lifecycle.sql?raw";

describe("MASTERS002A owner lifecycle", () => {
  it("limits reads and transitions to the current owner", () => {
    expect(migration).toContain("go_irl_auth_user_key()");
    expect(migration).toContain("p.owner_user_key");
    expect(migration).toContain("d.status = 'pending'");
    expect(migration).toContain("'confirmed', 'declined', 'cancelled'");
    expect(migration).toContain("grant execute on function public.go_irl_masters002_list_dispatches()");
    expect(migration).not.toMatch(/client_name|client_contact|phone|email|notes/i);
  });
});

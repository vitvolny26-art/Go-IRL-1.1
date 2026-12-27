import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/20261227103000_masters002_current_owner_dispatch_read.sql"), "utf8");

describe("MASTERS002 owner isolation", () => {
  it("resolves the active owner from authenticated claims", () => {
    expect(migration).toContain("go_irl_auth_user_key()");
    expect(migration).toContain("p.owner_user_key = public.go_irl_auth_user_key()");
    expect(migration).not.toContain("p_master_id");
  });

  it("does not expose direct table access", () => {
    expect(migration).toContain("revoke all on function public.go_irl_masters002_list_dispatches()");
    expect(migration).toContain("grant execute on function public.go_irl_masters002_list_dispatches() to authenticated");
  });
});

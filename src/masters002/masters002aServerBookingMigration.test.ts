import { describe, expect, it } from "vitest";
import migration from "../../supabase/migrations/20261227120000_masters002a_server_booking_gate.sql?raw";

describe("MASTERS002A server booking gate", () => {
  it("is technical-only and owner-scoped", () => {
    expect(migration).toContain("security definer set search_path = public, pg_temp");
    expect(migration).toContain("public.go_irl_auth_user_key()");
    expect(migration).toContain("grant execute on function public.go_irl_masters002_create_dispatch");
    expect(migration).toContain("masters002a_slot_taken");
    expect(migration).not.toMatch(/client_name|client_contact|phone|email|notes/i);
  });
});

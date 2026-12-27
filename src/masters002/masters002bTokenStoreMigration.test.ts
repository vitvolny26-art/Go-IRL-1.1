import { describe, expect, it } from "vitest";
import migration from "../../supabase/migrations/20261227130000_masters002b_zoho_connections.sql?raw";

describe("MASTERS002B Zoho token store", () => {
  it("stores only per-master technical ciphertext metadata", () => {
    expect(migration).toContain("masters002_zoho_connections");
    expect(migration).toContain("access_token_ciphertext");
    expect(migration).toContain("refresh_token_ciphertext");
    expect(migration).toContain("revoke all on public.masters002_zoho_connections from anon, authenticated");
    expect(migration).not.toMatch(/client_name|client_contact|phone|email|notes/i);
  });
});

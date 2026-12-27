import { describe, expect, it } from "vitest";
import clientsSource from "./Masters002MyClientsPanel.tsx?raw";
import bookingsSource from "./Masters002MyBookingsPanel.tsx?raw";

describe("MASTERS002 local-only boundary", () => {
  it("keeps client records in browser storage", () => {
    expect(clientsSource).toContain("localStorage");
    expect(clientsSource).not.toMatch(/supabase|fetch|rpc|functions\/v1/i);
  });
  it("keeps the local booking calendar independent from the server", () => {
    expect(bookingsSource).toContain("localStorage");
    expect(bookingsSource).not.toMatch(/supabase|fetch|rpc|functions\/v1/i);
  });
});

import { describe, expect, it, vi } from "vitest";
import { createMasters002ZohoContactsClient } from "./masters002-zoho-client";

describe("MASTERS002B Zoho Contacts adapter", () => {
  it("calls Zoho upsert with the local technical ID", async () => {
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => { expect(init?.headers).toMatchObject({ Authorization: "Zoho-oauthtoken token-123" }); expect(String(init?.body)).toContain("GO_IRL_Client_ID"); return new Response(JSON.stringify({ data: [{ status: "success" }] }), { status: 200 }); });
    await expect(createMasters002ZohoContactsClient({ accessToken: "token-123", fetchImpl }).upsertContact({ id: "c1", name: "Anna", contact: "+420" })).resolves.toBe("created");
  });

  it("fails closed on provider errors", async () => {
    const fetchImpl = vi.fn(async () => new Response("error", { status: 401 }));
    await expect(createMasters002ZohoContactsClient({ accessToken: "token-123", fetchImpl }).upsertContact({ id: "c1", name: "Anna" })).rejects.toThrow("masters002_zoho_contact_upsert_failed");
  });
});

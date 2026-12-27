import { describe, expect, it } from "vitest";
import { createMasters002ZohoAuthorizationUrl, disconnectMasters002Zoho, readMasters002ZohoConnection, saveMasters002ZohoConnection } from "./zohoConnection";

const storage = () => { const values = new Map<string, string>(); return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) }; };

describe("MASTERS002B personal Zoho connection", () => {
  it("builds OAuth authorization without client data", () => {
    const url = new URL(createMasters002ZohoAuthorizationUrl({ authorizationEndpoint: "https://accounts.zoho.eu/oauth/v2/auth", clientId: "client-1", redirectUri: "https://go-irl.fun/masters/zoho/callback", state: "state-1", scope: "ZohoCRM.modules.READ" }));
    expect(url.searchParams.get("client_id")).toBe("client-1");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("ZohoCRM.modules.READ");
    expect(url.toString()).not.toMatch(/name|phone|email|contact/i);
  });

  it("stores only technical connection metadata locally", () => {
    const local = storage();
    saveMasters002ZohoConnection({ provider: "zoho", status: "connected", accountId: "account-1", organizationId: "org-1", contactsUrl: "https://crm.zoho.eu/crm/org-1/tab/Contacts", connectedAt: "2026-12-27T10:00:00Z" }, local);
    expect(readMasters002ZohoConnection(local)).toMatchObject({ provider: "zoho", status: "connected", accountId: "account-1" });
    expect(JSON.stringify(readMasters002ZohoConnection(local))).not.toMatch(/name|phone|email|notes/i);
  });

  it("disconnects without leaving tokens or client records", () => {
    const local = storage();
    saveMasters002ZohoConnection({ provider: "zoho", status: "connected", accountId: "account-1" }, local);
    expect(disconnectMasters002Zoho(local)).toEqual({ provider: "zoho", status: "disconnected" });
    expect(readMasters002ZohoConnection(local).accountId).toBeUndefined();
  });
});

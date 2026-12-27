import type { Masters002LocalClient } from "./masters002-zoho-sync";

type ZohoContactResponse = { data?: Array<{ details?: { id?: string }; status?: string }> };
type ZohoFetch = (url: string, init?: RequestInit) => Promise<Response>;

export const createMasters002ZohoContactsClient = (input: { accessToken: string; apiDomain?: string; fetchImpl?: ZohoFetch }) => {
  const fetchImpl = input.fetchImpl || fetch;
  const base = input.apiDomain || "https://www.zohoapis.eu";
  const headers = { Authorization: `Zoho-oauthtoken ${input.accessToken}`, "Content-Type": "application/json" };
  return {
    upsertContact: async (client: Masters002LocalClient & { id: string }): Promise<"created" | "updated"> => {
      const payload = { data: [{ Last_Name: client.name, Description: client.notes || undefined, GO_IRL_Client_ID: client.id, Phone: client.contact || undefined }] };
      const response = await fetchImpl(`${base}/crm/v6/Contacts/upsert`, { method: "POST", headers, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error("masters002_zoho_contact_upsert_failed");
      const result = await response.json() as ZohoContactResponse;
      const status = result.data?.[0]?.status;
      if (status === "success" || status === "updated") return status === "updated" ? "updated" : "created";
      throw new Error("masters002_zoho_contact_upsert_invalid");
    },
  };
};

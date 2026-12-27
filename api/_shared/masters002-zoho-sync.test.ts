import { describe, expect, it, vi } from "vitest";
import { syncMasters002ClientsToZoho } from "./masters002-zoho-sync";

describe("MASTERS002B transient Zoho sync", () => {
  it("deduplicates by local client id and returns technical counts only", async () => {
    const upsertContact = vi.fn(async ({ externalId }: { externalId: string }) => externalId === "c1" ? "created" as const : "updated" as const);
    const result = await syncMasters002ClientsToZoho([{ id: "c1", name: "Anna", contact: "+420" }, { id: "c1", name: "Anna updated" }, { id: "c2", name: "Boris" }], { upsertContact });
    expect(upsertContact).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ created: 1, updated: 1, failedIds: [] });
    expect(JSON.stringify(result)).not.toMatch(/Anna|Boris|420/);
  });

  it("reports failed local ids without aborting the batch", async () => {
    const upsertContact = vi.fn(async ({ externalId }: { externalId: string }) => { if (externalId === "bad") throw new Error("provider"); return "created" as const; });
    await expect(syncMasters002ClientsToZoho([{ id: "bad", name: "Bad" }, { id: "ok", name: "Good" }], { upsertContact })).resolves.toEqual({ created: 1, updated: 0, failedIds: ["bad"] });
  });
});

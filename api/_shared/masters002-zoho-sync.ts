export type Masters002LocalClient = Readonly<{ id: string; name: string; contact?: string; notes?: string }>;
export type Masters002ZohoSyncResult = Readonly<{ created: number; updated: number; failedIds: string[] }>;

type ZohoClient = { upsertContact: (input: { externalId: string; name: string; contact?: string; notes?: string }) => Promise<"created" | "updated"> };

export const syncMasters002ClientsToZoho = async (clients: readonly Masters002LocalClient[], zoho: ZohoClient): Promise<Masters002ZohoSyncResult> => {
  const unique = new Map<string, Masters002LocalClient>();
  clients.forEach((client) => { if (typeof client.id === "string" && client.id && typeof client.name === "string" && client.name.trim()) unique.set(client.id, client); });
  let created = 0; let updated = 0; const failedIds: string[] = [];
  for (const client of unique.values()) {
    try {
      const result = await zoho.upsertContact({ externalId: client.id, name: client.name.trim(), ...(client.contact ? { contact: client.contact.trim() } : {}), ...(client.notes ? { notes: client.notes.trim() } : {}) });
      if (result === "created") created += 1; else updated += 1;
    } catch { failedIds.push(client.id); }
  }
  return { created, updated, failedIds };
};

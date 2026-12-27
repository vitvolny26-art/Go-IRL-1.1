import { useState } from "react";
import { getTrustedAccessToken } from "../authSession";
import type { BeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountScope";

type LocalClient = { id: string; name: string; contact: string; notes: string; updatedAt: string };
export function Masters002ZohoSyncButton({ scope, clients, onMessage }: { scope: BeautyWorkspaceScope; clients: LocalClient[]; onMessage: (message: string) => void }) {
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    setSyncing(true);
    try {
      const token = await getTrustedAccessToken();
      if (!token) throw new Error("session");
      const response = await fetch(`/api/masters/zoho?action=sync&masterKey=${encodeURIComponent(scope.key)}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ clients }) });
      const result = await response.json() as { created?: number; updated?: number; failedIds?: string[]; error?: string };
      if (!response.ok) throw new Error(result.error || "sync_failed");
      onMessage(`Синхронизация: создано ${result.created || 0}, обновлено ${result.updated || 0}, ошибок ${result.failedIds?.length || 0}`);
    } catch { onMessage("Не удалось синхронизировать с Zoho"); } finally { setSyncing(false); }
  };
  return <button type="button" onClick={() => void sync()} disabled={syncing || clients.length === 0}>{syncing ? "Синхронизация…" : "Синхронизировать с Zoho"}</button>;
}

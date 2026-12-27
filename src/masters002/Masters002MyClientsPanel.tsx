import { useEffect, useState } from "react";
import type { BeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountScope";
import { Masters002ZohoConnectionPanel } from "./Masters002ZohoConnectionPanel";
import { Masters002ZohoSyncButton } from "./Masters002ZohoSyncButton";

type LocalClient = { id: string; name: string; contact: string; notes: string; updatedAt: string };

const storageKey = (scope: BeautyWorkspaceScope) => `go-irl:masters002:local-clients:v1:${scope.key}`;

const readClients = (scope: BeautyWorkspaceScope): LocalClient[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey(scope)) || "[]");
    return Array.isArray(value) ? value.filter((item): item is LocalClient => Boolean(item && typeof item === "object" && typeof (item as LocalClient).id === "string" && typeof (item as LocalClient).name === "string")) : [];
  } catch { return []; }
};

const download = (filename: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
};

export function Masters002MyClientsPanel({ scope }: { scope: BeautyWorkspaceScope }) {
  const [clients, setClients] = useState<LocalClient[]>(() => readClients(scope));
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { localStorage.setItem(storageKey(scope), JSON.stringify(clients)); }, [clients, scope]);
  const addClient = () => {
    if (!name.trim()) return;
    setClients((current) => [{ id: crypto.randomUUID(), name: name.trim(), contact: contact.trim(), notes: notes.trim(), updatedAt: new Date().toISOString() }, ...current]);
    setName(""); setContact(""); setNotes("");
  };
  const exportClients = () => download(`go-irl-my-clients-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), clients }, null, 2));
  const importClients = async (file: File) => {
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || (parsed as Record<string, unknown>).schemaVersion !== 1 || !Array.isArray((parsed as Record<string, unknown>).clients)) throw new Error();
      const incoming = (parsed as { clients: unknown[] }).clients.filter((item): item is LocalClient => Boolean(item && typeof item === "object" && typeof (item as LocalClient).id === "string" && typeof (item as LocalClient).name === "string"));
      if (incoming.length !== (parsed as { clients: unknown[] }).clients.length) throw new Error();
      const merged = [...clients]; incoming.forEach((client) => { const index = merged.findIndex((item) => item.id === client.id); if (index >= 0) merged[index] = client; else merged.push(client); });
      setClients(merged); setMessage(`Восстановлено локально: ${incoming.length}`);
    } catch { setMessage("Не удалось восстановить: файл повреждён или имеет неверный формат"); }
  };
  return <section className="masters002-my-clients" aria-labelledby="masters002-my-clients-title">
    <Masters002ZohoConnectionPanel masterKey={scope.key} /><Masters002ZohoSyncButton scope={scope} clients={clients} onMessage={setMessage} />
    <div><h2 id="masters002-my-clients-title">Мои клиенты</h2><p>Локальная база на этом устройстве. Эти данные не отправляются на сервер.</p><button type="button" onClick={exportClients}>Экспортировать локальную базу</button><label>Восстановить из файла<input type="file" accept="application/json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void importClients(file); event.currentTarget.value = ""; }} /></label>{message && <p role="status">{message}</p>}</div>
    <div className="masters002-client-form"><input aria-label="Имя клиента" placeholder="Имя клиента" value={name} onChange={(event) => setName(event.target.value)} /><input aria-label="Контакт клиента" placeholder="Телефон или другой контакт" value={contact} onChange={(event) => setContact(event.target.value)} /><textarea aria-label="Заметка о клиенте" placeholder="Заметка" value={notes} onChange={(event) => setNotes(event.target.value)} /><button type="button" onClick={addClient}>Добавить локально</button></div>
    {clients.length === 0 ? <p>Пока нет клиентов. Добавьте первую карточку — она останется только на этом устройстве.</p> : <ul>{clients.map((client) => <li key={client.id}><strong>{client.name}</strong>{client.contact && <span> · {client.contact}</span>}{client.notes && <p>{client.notes}</p>}</li>)}</ul>}
  </section>;
}

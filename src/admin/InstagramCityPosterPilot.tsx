import { useState } from "react";
import { getTrustedAccessToken } from "../authSession";

type Card = { eventId: string; caption: string; imageUrl: string; fingerprint: string; expiresAt: string };
type PilotRecord = { status: string; media_id: string | null };
type Preview = { card: Card; record: PilotRecord | null };
const path = "/api/admin/session?probe=instagram-city-poster-pilot";
const choices = [{id:"3bc82571-fad6-43eb-9420-c8ca4e76d903",label:"Kvarky a škvarky"}, {id:"7fe44af4-a238-4e95-9abc-883d05cd5dff",label:"Волейбол 27.12, 18:00"}];
async function request(method: "GET" | "POST", eventId: string, card?: Card) {
  const token = await getTrustedAccessToken();
  if (!token) throw new Error("trusted_session_required");
  const response = await fetch(path + "&eventId=" + encodeURIComponent(eventId), {
    method,
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(method === "POST" ? { "content-type": "application/json" } : {}) },
    ...(method === "POST" && card ? { body: JSON.stringify({ confirm: true, fingerprint: card.fingerprint }) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "instagram_pilot_unavailable");
  return result;
}
export function InstagramCityPosterPilot({ authorized }: { authorized: boolean }) {
  const [selectedId, setSelectedId] = useState(choices[0].id);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = async () => {
    setBusy(true); setMessage(""); setPreview(null);
    try { setPreview(await request("GET", selectedId) as Preview); }
    catch (error) { setMessage(error instanceof Error ? error.message : "instagram_pilot_unavailable"); }
    finally { setBusy(false); }
  };
  const publish = async () => {
    if (!preview || preview.record || busy) return;
    setBusy(true); setMessage("");
    const card = preview.card;
    // Lock the UI before the request. A fresh preview may be loaded for reconciliation.
    setPreview(null);
    try {
      const result = await request("POST", card.eventId, card);
      setMessage(`Опубликовано в Instagram. Media ID: ${String(result.mediaId)}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "instagram_pilot_reconcile_required");
    } finally { setBusy(false); }
  };
  return <article className="admin-login-card admin-integration-row">
    <div className="admin-integration-copy">
      <strong>Instagram — один пилотный пост (superadmin)</strong>
      <p>Публичная афиша Оломоуца. Предпросмотр ничего не публикует.</p>
      <select value={selectedId} disabled={busy} onChange={event => { setSelectedId(event.target.value); setPreview(null); setMessage(""); }}>{choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select>
      <button className="admin-integration-action" type="button" disabled={!authorized || busy} onClick={() => void load()}>Предпросмотр Instagram</button>
      {preview && <div>
        <img src={preview.card.imageUrl} alt="Обложка афиши" style={{ maxWidth: "100%", width: 240 }} />
        <p style={{ whiteSpace: "pre-line" }}>{preview.card.caption}</p>
        {preview.record ? <p>Уже начата публикация: {preview.record.status} {preview.record.media_id || ""}. Повторная отправка заблокирована.</p>
          : <button className="admin-integration-action" type="button" disabled={busy} onClick={() => void publish()}>Опубликовать один пост в @go_irl_olomouc</button>}
      </div>}
      {message && <p role="status">{message}</p>}
    </div>
  </article>;
}

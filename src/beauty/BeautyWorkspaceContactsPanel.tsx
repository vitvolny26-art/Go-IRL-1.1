import { useEffect, useState } from "react";
import { getTrustedAccessToken, isBrowserMockMode } from "../authSession";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import { BeautyContactChannelsEditor } from "./BeautyContactChannelsEditor";
import { beautyContactPublication, loadBeautyContactDraft, saveBeautyContactDraft } from "./beautyContactDraftStorage";
import { emptyBeautyMasterContacts, type BeautyMasterContacts } from "./beautyMasterContacts";

/** Shared for nails, barber, massage and hairdresser. No draft is sent to Supabase. */
export function BeautyWorkspaceContactsPanel() {
  const [context, setContext] = useState<{ profileId: string; scopeKey: string } | null>(null);
  const [contacts, setContacts] = useState<BeautyMasterContacts>(emptyBeautyMasterContacts);
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    let active = true;
    if (isBrowserMockMode()) return;
    let scope: ReturnType<typeof captureBeautyWorkspaceScope>;
    try { scope = captureBeautyWorkspaceScope(); } catch { return; }
    void (async () => {
      try {
        const { data, error } = await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_profile_v3");
        assertBeautyWorkspaceScope(scope);
        if (!active || error) return;
        const row = Array.isArray(data) ? data[0] : data;
        const profileId = row?.profile_id;
        if (typeof profileId !== "string" || !/^[0-9a-f-]{36}$/i.test(profileId)) return;
        setContacts(loadBeautyContactDraft(window.localStorage, scope.key, profileId));
        setContext({ profileId, scopeKey: scope.key });
      } catch { if (active) setStatus("Не удалось получить профиль для публикации"); }
    })();
    return () => { active = false; setContext(null); setContacts(emptyBeautyMasterContacts()); };
  }, []);
  if (!context) return null;
  const save = () => {
    const scope = captureBeautyWorkspaceScope();
    if (scope.key !== context.scopeKey) throw new Error("beauty_contact_scope_changed");
    saveBeautyContactDraft(window.localStorage, context.scopeKey, context.profileId, contacts);
    setStatus("Черновик сохранён на устройстве");
  };
  const publish = async () => {
    setPublishing(true); setStatus("");
    try {
      const scope = captureBeautyWorkspaceScope();
      if (scope.key !== context.scopeKey) throw new Error("beauty_contact_scope_changed");
      const token = await getTrustedAccessToken();
      assertBeautyWorkspaceScope(scope);
      if (!token) throw new Error("missing_session");
      const response = await fetch(`/api/masters-contacts?profileId=${encodeURIComponent(context.profileId)}`, {
        method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(beautyContactPublication(contacts)),
      });
      assertBeautyWorkspaceScope(scope);
      if (!response.ok) throw new Error("publish_failed");
      setStatus("Контакты опубликованы");
    } catch { setStatus("Публикация не выполнена"); throw new Error("publish_failed"); }
    finally { setPublishing(false); }
  };
  return <section className="is-wide">
    <BeautyContactChannelsEditor contacts={contacts} onChange={setContacts} onSaveDraft={save} onPublish={publish} publishing={publishing} />
    {status && <p role="status">{status}</p>}
  </section>;
}

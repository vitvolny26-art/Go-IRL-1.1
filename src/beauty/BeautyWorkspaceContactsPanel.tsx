import { useEffect, useRef, useState } from "react";
import { getTrustedAccessToken, isBrowserMockMode, trustedAuthSessionChangedEvent } from "../authSession";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import { BeautyContactChannelsEditor } from "./BeautyContactChannelsEditor";
import {
  beautyContactDraftKey, beautyContactPublication, beautyContactsFromPublished,
  loadBeautyContactDraft, saveBeautyContactDraft,
} from "./beautyContactDraftStorage";
import { emptyBeautyMasterContacts, type BeautyMasterContacts } from "./beautyMasterContacts";
import { withLegacyContacts } from "./beautyLegacyContactMigration";

/** Universal editor: only this owner's scoped local draft or this master's public snapshot can populate it. */
export function BeautyWorkspaceContactsPanel({ legacyContact, legacyInstagram }: { legacyContact: string; legacyInstagram: string }) {
  const [context, setContext] = useState<{ profileId: string; scopeKey: string } | null>(null);
  const [contacts, setContacts] = useState<BeautyMasterContacts>(emptyBeautyMasterContacts);
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState("Проверяем профиль для сохранения контактов…");
  const [sessionRevision, setSessionRevision] = useState(0);
  const legacy = useRef({ contact: legacyContact, instagram: legacyInstagram });

  // Editing existing phone/Instagram fields must not reload or discard unsaved messenger edits.
  useEffect(() => { legacy.current = { contact: legacyContact, instagram: legacyInstagram }; },
    [legacyContact, legacyInstagram]);

  useEffect(() => {
    const changed = () => setSessionRevision(value => value + 1);
    window.addEventListener(trustedAuthSessionChangedEvent, changed);
    return () => window.removeEventListener(trustedAuthSessionChangedEvent, changed);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setContext(null);
    setContacts(emptyBeautyMasterContacts());
    if (isBrowserMockMode()) {
      setStatus("Демонстрационный режим: для публикации нужен вход владельца.");
      return () => controller.abort();
    }
    let scope: ReturnType<typeof captureBeautyWorkspaceScope>;
    try {
      scope = captureBeautyWorkspaceScope();
    } catch {
      setStatus("Не удалось определить владельца. Войдите в кабинет заново.");
      return () => controller.abort();
    }
    setStatus("Загружаем контакты мастера…");
    void (async () => {
      try {
        const { data, error } = await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_profile_v3");
        assertBeautyWorkspaceScope(scope);
        if (!active) return;
        if (error) throw new Error("profile_lookup_failed");
        const row = Array.isArray(data) ? data[0] : data;
        const profileId = row?.profile_id;
        if (typeof profileId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(profileId)) {
          setStatus("Не найден профиль текущего владельца. Контакты не опубликованы.");
          return;
        }

        // Always read the current public state before allowing replacement, so a
        // new device cannot accidentally revoke channels published on another device.
        const response = await fetch(`/api/masters-contacts?profileId=${encodeURIComponent(profileId)}`, {
          signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw new Error("published_contacts_unavailable");
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("contacts" in payload))
          throw new Error("invalid_published_contacts");
        assertBeautyWorkspaceScope(scope);
        if (!active) return;
        const stored = beautyContactsFromPublished((payload as { contacts: unknown }).contacts);
        const key = beautyContactDraftKey(scope.key, profileId);
        const localDraft = window.localStorage.getItem(key);
        const next = localDraft === null
          ? stored
          : loadBeautyContactDraft(window.localStorage, scope.key, profileId);
        const { contact, instagram } = legacy.current;
        setContacts(withLegacyContacts(next, contact, instagram));
        setContext({ profileId, scopeKey: scope.key });
        setStatus("");
      } catch {
        if (active && !controller.signal.aborted)
          setStatus("Контакты не загружены. Сохранение отключено во избежание потери опубликованных ссылок.");
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [sessionRevision]);

  const publish = async () => {
    if (!context) return;
    setPublishing(true);
    setStatus("");
    try {
      const scope = captureBeautyWorkspaceScope();
      if (scope.key !== context.scopeKey) throw new Error("beauty_contact_scope_changed");
      const token = await getTrustedAccessToken();
      assertBeautyWorkspaceScope(scope);
      if (!token) throw new Error("missing_session");
      const response = await fetch(`/api/masters-contacts?profileId=${encodeURIComponent(context.profileId)}`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(beautyContactPublication(contacts)),
      });
      assertBeautyWorkspaceScope(scope);
      if (!response.ok) throw new Error("publish_failed");
      try {
        saveBeautyContactDraft(window.localStorage, context.scopeKey, context.profileId, contacts);
        setStatus("Контакты сохранены и опубликованы");
      } catch {
        setStatus("Контакты опубликованы, но черновик не сохранился на устройстве");
      }
    } catch {
      setStatus("Публикация не выполнена. Проверьте авторизацию и соединение.");
    } finally { setPublishing(false); }
  };

  return <section className="is-wide">
    <BeautyContactChannelsEditor contacts={contacts} onChange={setContacts} onPublish={publish}
      publishing={publishing} disabled={!context} />
    {status && <p role="status">{status}</p>}
  </section>;
}

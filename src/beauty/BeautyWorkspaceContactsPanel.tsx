import { useEffect, useState } from "react";
import { getTrustedAccessToken, isBrowserMockMode, trustedAuthSessionChangedEvent } from "../authSession";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import { BeautyContactChannelsEditor } from "./BeautyContactChannelsEditor";
import { beautyContactPublication, loadBeautyContactDraft, saveBeautyContactDraft } from "./beautyContactDraftStorage";
import { beautyContactLink, emptyBeautyMasterContacts, type BeautyMasterContacts } from "./beautyMasterContacts";

/** Keep the existing profile fields intact; publish them alongside new messenger links. */
function withLegacyContacts(draft: BeautyMasterContacts, contact: string, instagram: string): BeautyMasterContacts {
  const result = { ...draft };
  if (!result.phone.value) {
    const number = contact.match(/\+[1-9](?:[\s().-]*\d){6,14}/)?.[0] ?? "";
    if (number && beautyContactLink("phone", { value: number, visible: true })) {
      result.phone = { value: number, visible: true };
    }
  }
  if (!result.instagram.value && beautyContactLink("instagram", { value: instagram, visible: true })) {
    result.instagram = { value: instagram, visible: true };
  }
  return result;
}

/** All professions use the same editor. Missing identity must show a reason, never silently hide fields. */
export function BeautyWorkspaceContactsPanel({ legacyContact, legacyInstagram }: { legacyContact: string; legacyInstagram: string }) {
  const [context, setContext] = useState<{ profileId: string; scopeKey: string } | null>(null);
  const [contacts, setContacts] = useState<BeautyMasterContacts>(emptyBeautyMasterContacts);
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState("Проверяем профиль для сохранения контактов…");
  const [sessionRevision, setSessionRevision] = useState(0);

  useEffect(() => {
    const changed = () => setSessionRevision(value => value + 1);
    window.addEventListener(trustedAuthSessionChangedEvent, changed);
    return () => window.removeEventListener(trustedAuthSessionChangedEvent, changed);
  }, []);

  useEffect(() => {
    let active = true;
    setContext(null);
    if (isBrowserMockMode()) {
      setContacts(withLegacyContacts(emptyBeautyMasterContacts(), legacyContact, legacyInstagram));
      setStatus("Демонстрационный режим: для публикации нужен вход владельца.");
      return;
    }
    let scope: ReturnType<typeof captureBeautyWorkspaceScope>;
    try {
      scope = captureBeautyWorkspaceScope();
    } catch {
      setStatus("Не удалось определить владельца. Войдите в кабинет заново.");
      return;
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
        const draft = loadBeautyContactDraft(window.localStorage, scope.key, profileId);
        setContacts(withLegacyContacts(draft, legacyContact, legacyInstagram));
        setContext({ profileId, scopeKey: scope.key });
        setStatus("");
      } catch {
        if (active) setStatus("Не удалось загрузить профиль. Выйдите и войдите в кабинет снова.");
      }
    })();
    return () => { active = false; };
  }, [sessionRevision, legacyContact, legacyInstagram]);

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
        method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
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

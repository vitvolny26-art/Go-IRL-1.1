import { BEAUTY_CONTACT_CHANNELS, beautyContactLink, emptyBeautyMasterContacts, type BeautyMasterContacts } from "./beautyMasterContacts";

/**
 * Device-only drafts. Storage keys are scoped to the authenticated account and
 * the master record; callers MUST pass IDs from the verified session, never UI input.
 * Never synchronize this object through beautyWorkspaceRepository or Supabase.
 */
export const beautyContactDraftKey = (accountId: string, masterId: string): string => {
  if (!/^(?:trusted|mock):[^\s]{1,256}$/.test(accountId) || !/^[a-zA-Z0-9_-]{8,128}$/.test(masterId)) {
    throw new Error("beauty_contact_scope_invalid");
  }
  return `goirl:masters:contact-draft:v1:${encodeURIComponent(accountId)}:${masterId}`;
};

export const loadBeautyContactDraft = (storage: Pick<Storage, "getItem">, accountId: string, masterId: string): BeautyMasterContacts => {
  const result = emptyBeautyMasterContacts();
  try {
    const raw = storage.getItem(beautyContactDraftKey(accountId, masterId));
    if (!raw) return result;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return result;
    const entries = parsed as Record<string, unknown>;
    for (const channel of BEAUTY_CONTACT_CHANNELS) {
      const entry = entries[channel];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.value !== "string" || candidate.value.length > 256) continue;
      result[channel] = { value: candidate.value, visible: candidate.visible === true };
    }
  } catch { /* Missing or corrupted device-only draft must not leak other accounts. */ }
  return result;
};

export const saveBeautyContactDraft = (storage: Pick<Storage, "setItem">, accountId: string, masterId: string, contacts: BeautyMasterContacts): void => {
  const sanitized = emptyBeautyMasterContacts();
  for (const channel of BEAUTY_CONTACT_CHANNELS) {
    const entry = contacts[channel];
    if (typeof entry?.value !== "string" || entry.value.length > 256) throw new Error("beauty_contact_invalid");
    sanitized[channel] = { value: entry.value, visible: entry.visible === true };
  }
  storage.setItem(beautyContactDraftKey(accountId, masterId), JSON.stringify(sanitized));
};

/** Publish only explicit visible and validated links; never upload private drafts. */
export const beautyContactPublication = (contacts: BeautyMasterContacts) =>
  (["viber", "whatsapp", "telegram", "messenger"] as const).flatMap(channel => {
    const entry = contacts[channel];
    const href = beautyContactLink(channel, entry);
    return href ? [{ channel, href }] : [];
  });

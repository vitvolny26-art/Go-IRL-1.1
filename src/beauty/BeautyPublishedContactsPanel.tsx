import { useEffect, useState } from "react";
import { BeautyPublicContactButtons } from "./BeautyPublicContactButtons";
import { sanitizePublishedBeautyContacts, type PublishedBeautyContact } from "./beautyPublishedContacts";

/** Public read is restricted to server-published URLs; never reads private device drafts. */
export function BeautyPublishedContactsPanel({ profileId }: { profileId: string }) {
  const [contacts, setContacts] = useState<readonly PublishedBeautyContact[]>([]);
  useEffect(() => {
    let active = true;
    setContacts([]);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(profileId)) return;
    const controller = new AbortController();
    void fetch(`/api/masters-contacts?profileId=${encodeURIComponent(profileId)}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("published_contacts_unavailable");
        const payload: unknown = await response.json();
        if (active && payload && typeof payload === "object" && "contacts" in payload)
          setContacts(sanitizePublishedBeautyContacts((payload as { contacts: unknown }).contacts));
      })
      .catch(() => { if (active) setContacts([]); });
    return () => { active = false; controller.abort(); };
  }, [profileId]);
  return <BeautyPublicContactButtons contacts={contacts} />;
}

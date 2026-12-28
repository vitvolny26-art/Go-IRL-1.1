import { describe, expect, it } from "vitest";
import { beautyContactDraftKey, beautyContactPublication, loadBeautyContactDraft, saveBeautyContactDraft } from "./beautyContactDraftStorage";
import { emptyBeautyMasterContacts } from "./beautyMasterContacts";

const accountA = "trusted:account_aaaaaaaa", accountB = "trusted:account_bbbbbbbb", master = "master_aaaaaaaa";
const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
};

describe("MASTERS private contact drafts", () => {
  it("isolates drafts across accounts", () => {
    const storage = memoryStorage();
    const draft = emptyBeautyMasterContacts();
    draft.phone = { value: "+420607457986", visible: true };
    saveBeautyContactDraft(storage, accountA, master, draft);
    expect(loadBeautyContactDraft(storage, accountB, master).phone.value).toBe("");
    expect(loadBeautyContactDraft(storage, accountA, master).phone.value).toBe("+420607457986");
  });
  it("isolates drafts across master records", () => {
    expect(beautyContactDraftKey(accountA, master)).not.toBe(beautyContactDraftKey(accountA, "master_bbbbbbbb"));
  });
  it("publishes existing phone and Instagram plus valid new messenger links", () => {
    const draft = emptyBeautyMasterContacts();
    draft.phone = { value: "+420607457986", visible: true };
    draft.instagram = { value: "@salonmaster", visible: true };
    draft.viber = { value: "+420607457986", visible: true };
    draft.whatsapp = { value: "+420607457986", visible: true };
    draft.telegram = { value: "@salonmaster", visible: true };
    draft.messenger = { value: "salon.master", visible: true };
    expect(beautyContactPublication(draft)).toEqual([
      { channel: "phone", href: "tel:+420607457986" },
      { channel: "viber", href: "viber://chat?number=%2B420607457986" },
      { channel: "whatsapp", href: "https://wa.me/420607457986" },
      { channel: "telegram", href: "https://t.me/salonmaster" },
      { channel: "instagram", href: "https://www.instagram.com/salonmaster/" },
      { channel: "messenger", href: "https://m.me/salon.master" },
    ]);
  });
  it("does not publish invisible or invalid values", () => {
    const draft = emptyBeautyMasterContacts();
    draft.phone = { value: "+420607457986", visible: false };
    draft.telegram = { value: "invalid username!", visible: true };
    draft.instagram = { value: "@salonmaster", visible: false };
    expect(beautyContactPublication(draft)).toEqual([]);
  });
  it("rejects invalid scope", () => {
    expect(() => beautyContactDraftKey("../", master)).toThrow("beauty_contact_scope_invalid");
  });
});

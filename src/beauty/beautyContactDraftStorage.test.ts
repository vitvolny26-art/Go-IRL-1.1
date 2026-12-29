import { describe, expect, it } from "vitest";
import { beautyContactDraftKey, beautyContactPublication, beautyContactsFromPublished, loadBeautyContactDraft, saveBeautyContactDraft } from "./beautyContactDraftStorage";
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
  it("rehydrates exact public links on another device without exposing hidden values", () => {
    const restored = beautyContactsFromPublished([
      { channel: "phone", href: "tel:+420607457986" },
      { channel: "viber", href: "viber://chat?number=%2B380997791168" },
      { channel: "whatsapp", href: "https://wa.me/380997791168" },
      { channel: "telegram", href: "https://t.me/+380997791168" },
      { channel: "instagram", href: "https://www.instagram.com/fateeva_ludmila/" },
      { channel: "messenger", href: "https://m.me/salon.master" },
      { channel: "telegram", href: "https://t.me/anothermaster" },
      { channel: "instagram", href: "https://attacker.example/" },
    ]);
    expect(restored.viber).toEqual({ value: "+380997791168", visible: true });
    expect(restored.whatsapp).toEqual({ value: "+380997791168", visible: true });
    expect(restored.telegram).toEqual({ value: "+380997791168", visible: true });
    expect(beautyContactPublication(restored)).toEqual([
      { channel: "phone", href: "tel:+420607457986" },
      { channel: "viber", href: "viber://chat?number=%2B380997791168" },
      { channel: "whatsapp", href: "https://wa.me/380997791168" },
      { channel: "telegram", href: "https://t.me/+380997791168" },
      { channel: "instagram", href: "https://www.instagram.com/fateeva_ludmila/" },
      { channel: "messenger", href: "https://m.me/salon.master" },
    ]);
  });
  it("keeps local drafts isolated by account and master even when both use published URLs", () => {
    const storage = memoryStorage();
    const first = beautyContactsFromPublished([{ channel: "telegram", href: "https://t.me/masterfirst" }]);
    saveBeautyContactDraft(storage, accountA, master, first);
    const secondMaster = "master_bbbbbbbb";
    const second = beautyContactsFromPublished([{ channel: "telegram", href: "https://t.me/mastersecond" }]);
    saveBeautyContactDraft(storage, accountA, secondMaster, second);
    expect(loadBeautyContactDraft(storage, accountA, master).telegram.value).toBe("masterfirst");
    expect(loadBeautyContactDraft(storage, accountA, secondMaster).telegram.value).toBe("mastersecond");
    expect(loadBeautyContactDraft(storage, accountB, master).telegram.value).toBe("");
  });

});

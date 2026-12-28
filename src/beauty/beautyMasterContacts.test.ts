import { describe, expect, it } from "vitest";
import { beautyContactLink, emptyBeautyMasterContacts, publicBeautyContactLinks } from "./beautyMasterContacts";
import { withLegacyContacts } from "./beautyLegacyContactMigration";

describe("MASTERS six-channel contacts", () => {
  it("defaults all channels to private and empty", () => {
    const contacts = emptyBeautyMasterContacts();
    expect(Object.keys(contacts)).toHaveLength(6);
    expect(publicBeautyContactLinks(contacts)).toEqual([]);
  });
  it("uses independent phone numbers and never falls back to another channel", () => {
    const contacts = emptyBeautyMasterContacts();
    contacts.phone = { value: "+420 607 457 986", visible: true };
    contacts.whatsapp = { value: "+380 997 791 168", visible: true };
    expect(publicBeautyContactLinks(contacts)).toEqual([
      { channel: "phone", href: "tel:+420607457986" },
      { channel: "whatsapp", href: "https://wa.me/380997791168" },
    ]);
  });
  it("keeps invisible contacts private and rejects invalid numbers", () => {
    expect(beautyContactLink("viber", { value: "+420607457986", visible: false })).toBeNull();
    expect(beautyContactLink("whatsapp", { value: "javascript:alert(1)", visible: true })).toBeNull();
  });
  it("supports usernames for Telegram, Instagram and Messenger", () => {
    expect(beautyContactLink("telegram", { value: "@beautymaster", visible: true })).toBe("https://t.me/beautymaster");
    expect(beautyContactLink("instagram", { value: "https://instagram.com/fateeva_ludmila/", visible: true })).toBe("https://www.instagram.com/fateeva_ludmila/");
    expect(beautyContactLink("messenger", { value: "https://m.me/beautymaster", visible: true })).toBe("https://m.me/beautymaster");
  });
  it("supports official Telegram phone links with privacy-dependent discovery", () => {
    expect(beautyContactLink("telegram", { value: "+380997791168", visible: true })).toBe("https://t.me/+380997791168");
  });
  it("migrates only explicit legacy combined messenger numbers, preserving existing phone and Instagram", () => {
    const draft = emptyBeautyMasterContacts();
    const result = withLegacyContacts(draft, "+420607457986; Viber, WhatsApp, Telegram +380997791168", "https://instagram.com/fateeva_ludmila/");
    expect(result.phone.value).toBe("+420607457986");
    expect(result.instagram.value).toBe("https://instagram.com/fateeva_ludmila/");
    expect(result.viber).toEqual({ value: "+380997791168", visible: true });
    expect(result.whatsapp).toEqual({ value: "+380997791168", visible: true });
    expect(result.telegram).toEqual({ value: "+380997791168", visible: true });
    const independent = emptyBeautyMasterContacts();
    independent.whatsapp = { value: "+420777888999", visible: false };
    expect(withLegacyContacts(independent, "+420607457986; Viber, WhatsApp, Telegram +380997791168", "").whatsapp).toEqual(independent.whatsapp);
    expect(withLegacyContacts(emptyBeautyMasterContacts(), "+420607457986", "").telegram.value).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import { beautyContactLink, emptyBeautyMasterContacts, publicBeautyContactLinks } from "./beautyMasterContacts";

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
  it("does not invent a Telegram username from a phone number", () => {
    expect(beautyContactLink("telegram", { value: "+380997791168", visible: true })).toBeNull();
  });
});

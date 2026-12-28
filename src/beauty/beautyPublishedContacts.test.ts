import { describe, expect, it } from "vitest";
import { sanitizePublishedBeautyContacts } from "./beautyPublishedContacts";

describe("published beauty contacts", () => {
  it("accepts only known channel-specific destinations", () => {
    expect(sanitizePublishedBeautyContacts([
      { channel: "whatsapp", href: "https://wa.me/420607457986" },
      { channel: "instagram", href: "https://evil.example/steal" },
      { channel: "telegram", href: "javascript:alert(1)" },
      { channel: "phone", href: "tel:+420607457986" },
      { channel: "telegram", href: "https://t.me/+380997791168" },
      { channel: "phone", href: "tel:+380997791168" },
    ])).toEqual([
      { channel: "whatsapp", href: "https://wa.me/420607457986" },
      { channel: "phone", href: "tel:+420607457986" },
      { channel: "telegram", href: "https://t.me/+380997791168" },
    ]);
  });
  it("fails closed on malformed publication payloads", () => {
    expect(sanitizePublishedBeautyContacts(null)).toEqual([]);
    expect(sanitizePublishedBeautyContacts({ phone: "+420607457986" })).toEqual([]);
  });
});

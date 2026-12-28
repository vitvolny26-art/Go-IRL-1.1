import { describe, expect, it } from "vitest";
import { beautyContactLink, emptyBeautyMasterContacts } from "./beautyMasterContacts";
import { beautyContactPublication } from "./beautyContactDraftStorage";
import { sanitizePublishedBeautyContacts } from "./beautyPublishedContacts";

describe("MASTERS publish contract integration", () => {
  it("only sends opted-in links from device draft to publication payload", () => {
    const draft = emptyBeautyMasterContacts();
    draft.phone = { value: "+420 607 457 986", visible: false };
    draft.whatsapp = { value: "+420 607 457 986", visible: true };
    draft.instagram = { value: "@salonmaster", visible: true };
    const published = sanitizePublishedBeautyContacts(beautyContactPublication(draft));
    expect(published).toEqual([
      { channel: "whatsapp", href: "https://wa.me/420607457986" },
      { channel: "instagram", href: "https://www.instagram.com/salonmaster/" },
    ]);
    expect(JSON.stringify(published)).not.toContain("phone");
  });
  it("revocation produces an empty replacement snapshot", () => {
    const draft = emptyBeautyMasterContacts();
    draft.telegram = { value: "@samplemaster", visible: true };
    expect(beautyContactLink("telegram", draft.telegram)).toBe("https://t.me/samplemaster");
    draft.telegram.visible = false;
    expect(beautyContactPublication(draft)).toEqual([]);
  });
});

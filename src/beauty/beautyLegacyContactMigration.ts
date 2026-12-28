import { beautyContactLink, type BeautyMasterContacts } from "./beautyMasterContacts";

/** Migrate only explicit legacy labels. Never guess a messenger's number from the main phone. */
export function withLegacyContacts(draft: BeautyMasterContacts, contact: string, instagram: string): BeautyMasterContacts {
  const result = { ...draft };
  const numbers = [...contact.matchAll(/\+[1-9](?:[\s().-]*\d){6,14}/g)]
    .map(match => match[0].replace(/[\s().-]/g, ""));
  if (!result.phone.value && numbers[0] && beautyContactLink("phone", { value: numbers[0], visible: true })) {
    result.phone = { value: numbers[0], visible: true };
  }
  if (!result.instagram.value && beautyContactLink("instagram", { value: instagram, visible: true })) {
    result.instagram = { value: instagram, visible: true };
  }
  // Old combined contact: "+420...; Viber, WhatsApp, Telegram +380..."
  const hasAllLabels = ["viber", "whatsapp", "telegram"].every(name => new RegExp(name, "i").test(contact));
  const sharedNumber = numbers.length > 1 ? numbers[numbers.length - 1] : null;
  if (hasAllLabels && sharedNumber && beautyContactLink("viber", { value: sharedNumber, visible: true })) {
    for (const channel of ["viber", "whatsapp", "telegram"] as const) {
      if (!result[channel].value) result[channel] = { value: sharedNumber, visible: true };
    }
  }
  return result;
}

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
  return result;
}

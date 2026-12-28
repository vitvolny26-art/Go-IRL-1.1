export type BeautyContactChannel = "phone" | "viber" | "whatsapp" | "telegram" | "instagram" | "messenger";
export type BeautyContactEntry = { value: string; visible: boolean };
export type BeautyMasterContacts = Record<BeautyContactChannel, BeautyContactEntry>;
export const BEAUTY_CONTACT_CHANNELS: readonly BeautyContactChannel[] = ["phone", "viber", "whatsapp", "telegram", "instagram", "messenger"];

export const emptyBeautyMasterContacts = (): BeautyMasterContacts =>
  Object.fromEntries(BEAUTY_CONTACT_CHANNELS.map(channel => [channel, { value: "", visible: false }])) as BeautyMasterContacts;

const phone = (value: string): string | null => {
  const compact = value.replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{6,14}$/.test(compact) ? compact : null;
};
const handle = (value: string): string => value.trim().replace(/^@/, "");
const safeHandle = (value: string): boolean => /^[A-Za-z0-9_]{5,32}$/.test(value);
const instagramHandle = (value: string): boolean => /^[A-Za-z0-9._]{1,30}$/.test(value);
const messengerHandle = (value: string): boolean => /^[A-Za-z0-9.]{5,100}$/.test(value);

/** Invalid or private entries never become public links. */
export const beautyContactLink = (channel: BeautyContactChannel, entry: BeautyContactEntry): string | null => {
  if (!entry.visible || !entry.value.trim()) return null;
  const raw = entry.value.trim();
  if (channel === "phone") { const number = phone(raw); return number ? `tel:${number}` : null; }
  if (channel === "viber") { const number = phone(raw); return number ? `viber://chat?number=${encodeURIComponent(number)}` : null; }
  if (channel === "whatsapp") { const number = phone(raw); return number ? `https://wa.me/${number.slice(1)}` : null; }
  if (channel === "telegram") {
    const number = phone(raw);
    if (number) return `https://t.me/${number}`;
    const username = handle(raw);
    return safeHandle(username) ? `https://t.me/${username}` : null;
  }
  if (channel === "instagram") {
    const username = raw.replace(/^https:\/\/(?:www\.)?instagram\.com\//i, "").replace(/\/$/, "").replace(/^@/, "");
    return instagramHandle(username) ? `https://www.instagram.com/${username}/` : null;
  }
  const page = raw.replace(/^https:\/\/(?:www\.)?m\.me\//i, "").replace(/\/$/, "");
  return messengerHandle(page) ? `https://m.me/${page}` : null;
};
export const publicBeautyContactLinks = (contacts: BeautyMasterContacts) =>
  BEAUTY_CONTACT_CHANNELS.flatMap(channel => {
    const href = beautyContactLink(channel, contacts[channel]);
    return href ? [{ channel, href }] : [];
  });

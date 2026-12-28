import type { BeautyContactChannel } from "./beautyMasterContacts";

export type PublishedBeautyContact = Readonly<{ channel: BeautyContactChannel; href: string }>;
const allowed: Record<BeautyContactChannel, (href: string) => boolean> = {
  phone: href => /^tel:\+[1-9]\d{6,14}$/.test(href),
  viber: href => /^viber:\/\/chat\?number=%2B[1-9]\d{6,14}$/i.test(href),
  whatsapp: href => /^https:\/\/wa\.me\/[1-9]\d{6,14}$/.test(href),
  telegram: href => /^https:\/\/t\.me\/(?:[A-Za-z0-9_]{5,32}|\+[1-9]\d{6,14})$/.test(href),
  instagram: href => /^https:\/\/www\.instagram\.com\/[A-Za-z0-9._]{1,30}\/$/.test(href),
  messenger: href => /^https:\/\/m\.me\/[A-Za-z0-9.]{5,100}$/.test(href),
};
export function sanitizePublishedBeautyContacts(value: unknown): PublishedBeautyContact[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<BeautyContactChannel>();
  const result: PublishedBeautyContact[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const channel = (entry as Record<string, unknown>).channel;
    const href = (entry as Record<string, unknown>).href;
    if (typeof channel !== "string" || !(channel in allowed) || typeof href !== "string") continue;
    const typedChannel = channel as BeautyContactChannel;
    if (seen.has(typedChannel) || !allowed[typedChannel](href)) continue;
    seen.add(typedChannel);
    result.push({ channel: typedChannel, href });
  }
  return result;
}

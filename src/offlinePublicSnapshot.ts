// Only explicitly projected, public catalog summaries. Never persist raw API/session,
// master/contact/member/client data, or write results. Read-only snapshots expire.
export type PublicOfflineCard = { title: string; description?: string; date?: string; location?: string; until?: string };
type Domain = "activities" | "city-posters" | "offers";
const prefix = "go-irl-offline-public-v1:";
const ttl = 24 * 60 * 60 * 1000;
const maxBytes = 220_000;
const field = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";
export function savePublicOfflineCards(domain: Domain, city: string, language: string, group: string, rows: readonly PublicOfflineCard[], now = Date.now()) {
  if (typeof window === "undefined" || !/^[a-z0-9-]+$/.test(city) || !/^(ru|uk|cs|en|pl|sk)$/.test(language)
    || !/^[a-z0-9-]+$/.test(group) || !["activities","city-posters","offers"].includes(domain)) return;
  try {
    const cards = rows.slice(0, 120).map(row => ({
      title: field(row.title, 180), description: field(row.description, 500),
      date: field(row.date, 80), location: field(row.location, 180), until: field(row.until, 40),
    })).filter(row => row.title);
    const key = prefix + [city, language, domain, group].join(":");
    const entries = Object.keys(localStorage).filter(k => k.startsWith(prefix)).map(k => {
      let at = 0; try { at = Number(JSON.parse(localStorage.getItem(k) || "{}").at) || 0; } catch { /* invalid */ }
      return { k, at };
    }).sort((a,b) => a.at-b.at);
    for (const entry of entries) if (now-entry.at > ttl || entry.at > now) localStorage.removeItem(entry.k);
    for (const entry of entries.filter(x => x.k !== key).slice(0, Math.max(0, entries.length-24))) localStorage.removeItem(entry.k);
    const encoded = JSON.stringify({ at: now, cards });
    if (encoded.length <= maxBytes) localStorage.setItem(key, encoded);
  } catch { /* cache unavailable; live reading must continue */ }
}

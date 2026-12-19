import { localeByLanguage } from "../i18n";
import type { Language } from "../types";

export function formatOfferDates(offer: { startsAt: string; endsAt: string | null; timezone: string }, language: Language) {
  const timeZone = offer.timezone || "Europe/Prague";
  const options = { day: "numeric", month: "short", timeZone } as const;
  const formatter = new Intl.DateTimeFormat(localeByLanguage[language], options);
  const start = new Date(offer.startsAt);
  if (!Number.isFinite(start.getTime())) return "";
  const startLabel = formatter.format(start);
  if (!offer.endsAt) return startLabel;

  const end = new Date(offer.endsAt);
  if (!Number.isFinite(end.getTime()) || end <= start) return startLabel;
  // A campaign ending at local midnight is not available on the new day.
  const endClock = new Intl.DateTimeFormat("en-GB", {
    timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(end);
  const displayEnd = endClock === "00:00:00" && end.getMilliseconds() === 0
    ? new Date(end.getTime() - 1)
    : end;
  const endLabel = formatter.format(displayEnd);
  return startLabel === endLabel ? startLabel : startLabel + " – " + endLabel;
}

const freeLabels: Record<Language, string> = { cs: "Zdarma", en: "Free", ru: "Бесплатно", uk: "Безкоштовно", pl: "Bezpłatnie", sk: "Zadarmo" };

export function formatOfferPrice(offer: { priceFrom: number | null; priceTo: number | null; currency: string | null; free: boolean }, language: Language) {
  if (offer.free) return freeLabels[language];
  if (offer.priceFrom === null && offer.priceTo === null) return "";
  const number = new Intl.NumberFormat(localeByLanguage[language]);
  const price = offer.priceFrom !== null && offer.priceTo !== null && offer.priceFrom !== offer.priceTo
    ? number.format(offer.priceFrom) + "–" + number.format(offer.priceTo)
    : number.format(offer.priceFrom ?? offer.priceTo ?? 0);
  return price + (offer.currency ? " " + offer.currency : "");
}

export const OFFER_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function buildOfferDetailsHref(offer: { canonicalSlug: string; cityId: string }) {
  return "/offers?" + new URLSearchParams({ event: offer.canonicalSlug, city: offer.cityId });
}

export function safeOfferSource(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

// Promotions share storage with event occurrences, but belong to the Offers feed.
export function isCityPostersOffer(row: { vertical?: unknown; subcategory?: unknown }): boolean {
  const kind = typeof row.subcategory === "string" ? row.subcategory.trim().toLowerCase() : "";
  return kind === "offer" || (row.vertical === "cinema" && kind === "promotion");
}

// Keep all already-shared Telegram links. Resolve their exact public entry kind before navigation.
export function cityPostersTelegramSlug(startParam: string | null | undefined): string {
  const prefix = "city-poster-";
  const slug = startParam?.startsWith(prefix) ? startParam.slice(prefix.length) : "";
  return slug.length <= 160 && /^[a-z0-9]+(?:-[a-z0-9]+)*-?$/.test(slug) ? slug : "";
}

export function cityPostersTelegramTarget(slug: string, row: { vertical?: unknown; subcategory?: unknown } | null): string {
  const offer = row !== null && isCityPostersOffer(row);
  return (offer ? "/offers?event=" : "/city-posters?detail=") + encodeURIComponent(slug);
}

// Promotions share storage with event occurrences, but belong to the Offers feed.
export function isCityPostersOffer(row: { vertical?: unknown; subcategory?: unknown }): boolean {
  const kind = typeof row.subcategory === "string" ? row.subcategory.trim().toLowerCase() : "";
  return kind === "offer" || (row.vertical === "cinema" && kind === "promotion");
}

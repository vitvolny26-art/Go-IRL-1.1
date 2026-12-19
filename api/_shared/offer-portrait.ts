const https = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
};

export function resolveOfferPortrait(metadata: Record<string, unknown>, cover: unknown, supabaseUrl: string): string | null {
  const explicit = https(metadata.hero_portrait_url);
  if (explicit) return explicit.href;

  // Older entries stored only the 4:3 URL. Existing publisher pairs have a shared stem
  // in the public offers bucket. A missing companion is handled by the image fallback.
  const asset = https(cover);
  const storage = https(supabaseUrl);
  if (!asset || !storage || asset.origin !== storage.origin || asset.search || asset.hash
    || !/^\/storage\/v1\/object\/public\/city-posters-media\/offers\/[a-z0-9][a-z0-9/_-]*-4x3\.(?:jpe?g|png|webp)$/i.test(asset.pathname)) return null;
  asset.pathname = asset.pathname.replace(/-4x3(\.[^.]+)$/, "-9x16$1");
  return asset.href;
}

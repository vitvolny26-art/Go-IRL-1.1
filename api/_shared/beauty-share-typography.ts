// GROOMING026 / BRAND001: shared allowlist for UI, Canvas and SVG.
export const beautyShareTitleFonts = ["classic", "serif", "sans"] as const;
export const beautyShareDescriptionFonts = ["serif", "sans"] as const;
export type BeautyShareTitleFont = typeof beautyShareTitleFonts[number];
export type BeautyShareDescriptionFont = typeof beautyShareDescriptionFonts[number];

export const normalizeBeautyShareTypography = (value?: { titleFont?: unknown; descriptionFont?: unknown } | null) => ({
  titleFont: value?.titleFont === "serif" || value?.titleFont === "sans" ? value.titleFont : "classic",
  descriptionFont: value?.descriptionFont === "sans" ? "sans" : "serif",
}) satisfies { titleFont: BeautyShareTitleFont; descriptionFont: BeautyShareDescriptionFont };

export const beautyShareFontFamilies = {
  classic: "GO IRL Beauty Script Web, GO IRL Beauty Script, Great Vibes, cursive",
  serif: "DejaVu Serif, Georgia, serif",
  sans: "DejaVu Sans, Arial, sans-serif",
} as const;

export const isDefaultBeautyShareTypography = (value?: { titleFont?: unknown; descriptionFont?: unknown } | null) => {
  const fonts = normalizeBeautyShareTypography(value);
  return fonts.titleFont === "classic" && fonts.descriptionFont === "serif";
};

/** Keep the original classic title sizing; use a conservative shared bound for new fonts. */
export const resolveBeautyShareTitleFontSize = (title: string, font: BeautyShareTitleFont): number => {
  const legacySize = title.length > 34 ? 62 : title.length > 24 ? 76 : 100;
  if (font === "classic") return legacySize;
  const glyphUnits = Array.from(title).reduce((sum, char) =>
    sum + (/[ilI1.,:;!| ]/u.test(char) ? 0.4 : /[MWЖШЩЮФ]/u.test(char) ? 1.15 : 0.85), 0);
  return Math.min(legacySize, Math.max(12, Math.floor(740 / Math.max(1, glyphUnits))));
};

import { describe, expect, it } from "vitest";
import { beautyShareFontFamilies, isDefaultBeautyShareTypography, normalizeBeautyShareTypography, resolveBeautyShareTitleFontSize } from "../../api/_shared/beauty-share-typography.js";
import { createDefaultBeautyWorkspace } from "./beautySetupModel";
import { buildBeautyShareCardFingerprint } from "./beautyShareCardModel";
import { buildBeautyShareCardPreviewInput, buildBeautyShareCardPreviewSvg } from "./beautyShareCardPreview";
import { beautyTranslationLanguages } from "./beautySetupModel";

describe("GROOMING026 BRAND001 typography", () => {
  it("normalizes missing and invalid values to legacy defaults", () => {
    expect(normalizeBeautyShareTypography()).toEqual({ titleFont: "classic", descriptionFont: "serif" });
    expect(normalizeBeautyShareTypography({ titleFont: '";<svg>', descriptionFont: "classic" })).toEqual(normalizeBeautyShareTypography());
    expect(isDefaultBeautyShareTypography({ titleFont: "invalid" })).toBe(true);
  });

  it("keeps the legacy fingerprint for missing or explicit default fonts", () => {
    const workspace = createDefaultBeautyWorkspace("en");
    delete workspace.shareCard.titleFont;
    delete workspace.shareCard.descriptionFont;
    const legacy = buildBeautyShareCardFingerprint(workspace);
    Object.assign(workspace.shareCard, normalizeBeautyShareTypography());
    expect(buildBeautyShareCardFingerprint(workspace)).toBe(legacy);
  });

  it("changes the fingerprint independently for title and description", () => {
    const workspace = createDefaultBeautyWorkspace("en");
    const legacy = buildBeautyShareCardFingerprint(workspace);
    workspace.shareCard.titleFont = "sans";
    const title = buildBeautyShareCardFingerprint(workspace);
    expect(title).not.toBe(legacy);
    workspace.shareCard.descriptionFont = "sans";
    expect(buildBeautyShareCardFingerprint(workspace)).not.toBe(title);
  });

  it("uses a bounded title size for wide names without changing the legacy font", () => {
    const title = "Ш".repeat(48);
    expect(resolveBeautyShareTitleFontSize(title, "classic")).toBe(62);
    expect(resolveBeautyShareTitleFontSize(title, "serif")).toBeLessThan(62);
    expect(resolveBeautyShareTitleFontSize(title, "sans")).toBeLessThan(62);
    const workspace = createDefaultBeautyWorkspace("ru");
    workspace.profile.displayName = title;
    workspace.shareCard.titleFont = "sans";
    const svg = buildBeautyShareCardPreviewSvg(workspace, "ru");
    expect(svg).toContain('font-family="' + beautyShareFontFamilies.sans + '" font-size="' + resolveBeautyShareTitleFontSize(title, "sans") + '"');
  });

  it.each(beautyTranslationLanguages)("passes the chosen fonts into the %s preview and SVG", (language) => {
    const workspace = createDefaultBeautyWorkspace(language);
    workspace.shareCard.titleFont = "sans";
    workspace.shareCard.descriptionFont = "sans";
    const input = buildBeautyShareCardPreviewInput(workspace, language);
    expect(input.titleFont).toBe("sans");
    expect(input.descriptionFont).toBe("sans");
    const svg = buildBeautyShareCardPreviewSvg(workspace, language);
    expect(svg).toContain('font-family="' + beautyShareFontFamilies.sans + '"');
    expect(svg).toContain('font-size="26" font-family="' + beautyShareFontFamilies.sans + '"');
    expect(svg).not.toContain('font-family="' + beautyShareFontFamilies.classic + '"');
  });
});

import type { BeautyWorkspace } from "./beautySetupModel";

const beautyShareTitleFontFamily = '"GO IRL Beauty Share Canvas"';
const beautyShareTitleFontFallback = '"GO IRL Beauty Script Web", "Great Vibes", cursive';
const beautyShareTitleFontUrl = "https://raw.githubusercontent.com/google/fonts/main/ofl/greatvibes/GreatVibes-Regular.ttf";
const beautyShareTitleFontTimeoutMs = 4_000;
let beautyShareTitleFontPromise: Promise<FontFace | null> | null = null;

const loadBeautyShareTitleFont = () => {
  beautyShareTitleFontPromise ||= (async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), beautyShareTitleFontTimeoutMs);
    try {
      const response = await fetch(beautyShareTitleFontUrl, {
        signal: controller.signal,
        cache: "force-cache",
      });
      if (!response.ok) throw new Error("beauty_share_title_font_download_failed");
      const fontBytes = await response.arrayBuffer();
      const font = new FontFace(
        "GO IRL Beauty Share Canvas",
        fontBytes,
        { style: "normal", weight: "400" },
      );
      document.fonts.add(font);
      return font;
    } catch {
      return null;
    } finally {
      window.clearTimeout(timeout);
    }
  })();
  return beautyShareTitleFontPromise;
};

export const drawBeautyShareTitle = async (
  context: CanvasRenderingContext2D,
  workspace: BeautyWorkspace,
) => {
  const title = workspace.profile.displayName.trim() || "GO IRL Beauty";
  const fontSize = title.length > 34 ? 62 : title.length > 24 ? 76 : 100;
  await loadBeautyShareTitleFont();

  context.save();
  context.font = `400 ${fontSize}px ${beautyShareTitleFontFamily}, ${beautyShareTitleFontFallback}`;
  context.textBaseline = "alphabetic";
  context.fillStyle = /^#[0-9a-f]{6}$/iu.test(workspace.shareCard.textColor)
    ? workspace.shareCard.textColor
    : "#ffffff";
  context.textAlign = "center";
  context.fillText(title, 442.5, 150);
  context.restore();
};

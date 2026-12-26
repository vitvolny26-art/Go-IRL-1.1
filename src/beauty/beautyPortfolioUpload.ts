import { readProfileAvatarAsDataUrl } from "../profileAvatar";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import type { BeautyPortfolioItem } from "./beautySetupModel";

export const beautyPortfolioMaxBytes = 8 * 1024 * 1024;
export const beautyPortfolioAcceptedTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const beautyPortfolioBucket = "beauty-share-cards";
export const beautyPortfolioStoredContentType = "image/jpeg";

export function validateBeautyPortfolioFile(file: Pick<File, "size" | "type">) {
  if (!beautyPortfolioAcceptedTypes.includes(file.type as (typeof beautyPortfolioAcceptedTypes)[number])) {
    throw new Error("beauty_portfolio_unsupported_type");
  }
  if (file.size > beautyPortfolioMaxBytes) {
    throw new Error("beauty_portfolio_file_too_large");
  }
}

export function buildBeautyPortfolioPath(
  userKey: string,
  _file: Pick<File, "name" | "type">,
  uniqueId: string = crypto.randomUUID(),
) {
  const safeUserKey = userKey.replace(/[^a-zA-Z0-9:_-]/g, "_");
  return `${safeUserKey}/beauty-portfolio/${uniqueId}.jpg`;
}

const normalizeBeautyPortfolioPhoto = async (file: File): Promise<File> => {
  if (file.type === beautyPortfolioStoredContentType) {
    return new File([file], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
      type: beautyPortfolioStoredContentType,
      lastModified: file.lastModified,
    });
  }
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    throw new Error("beauty_portfolio_normalization_unavailable");
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxDimension = 2560;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("beauty_portfolio_normalization_unavailable");
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (result) => result ? resolve(result) : reject(new Error("beauty_portfolio_normalization_failed")),
      beautyPortfolioStoredContentType,
      0.9,
    ));
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", {
      type: beautyPortfolioStoredContentType,
      lastModified: file.lastModified,
    });
  } finally {
    bitmap.close();
  }
};

// A previously local demo draft can contain image bytes instead of a server URL.
// Only bounded, supported, base64 images are accepted; no network URL is fetched.
export function decodeLocalBeautyPortfolioPhoto(value: string): File {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new Error("beauty_portfolio_invalid_local_image");
  if (match[2].length > Math.ceil(beautyPortfolioMaxBytes / 3) * 4) {
    throw new Error("beauty_portfolio_file_too_large");
  }
  const decoded = atob(match[2]);
  const bytes = Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  const file = new File([bytes], "portfolio-import", { type: match[1] });
  validateBeautyPortfolioFile(file);
  return file;
}

async function uploadTrustedBeautyPortfolioPhoto(file: File, scope: BeautyWorkspaceScope) {
  assertBeautyWorkspaceScope(scope);
  if (!scope.key.startsWith("trusted:")) throw new Error("beauty_trusted_auth_required");
  const userKey = decodeURIComponent(scope.key.slice("trusted:".length));
  if (!userKey) throw new Error("beauty_scope_missing");
  // Deterministic owner-scoped content address makes recovery retry safe.
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  assertBeautyWorkspaceScope(scope);
  const path = buildBeautyPortfolioPath(userKey, file, id);
  const storage = beautyWorkspaceSupabase(scope).storage.from(beautyPortfolioBucket);
  const { error } = await storage.upload(path, file, {
    cacheControl: "3600",
    contentType: beautyPortfolioStoredContentType,
    upsert: true,
  });
  assertBeautyWorkspaceScope(scope);
  if (error) throw error;
  const url = storage.getPublicUrl(path).data.publicUrl;
  if (!url.startsWith("https://")) throw new Error("beauty_portfolio_invalid_storage_url");
  return url;
}

export async function uploadBeautyPortfolioPhoto(file: File, scope = captureBeautyWorkspaceScope()) {
  assertBeautyWorkspaceScope(scope);
  validateBeautyPortfolioFile(file);
  const normalizedFile = await normalizeBeautyPortfolioPhoto(file);
  validateBeautyPortfolioFile(normalizedFile);
  assertBeautyWorkspaceScope(scope);
  // Trusted owner storage wins over the legacy demo feature flag.
  if (scope.key.startsWith("mock:")) return readProfileAvatarAsDataUrl(normalizedFile);
  return uploadTrustedBeautyPortfolioPhoto(normalizedFile, scope);
}

export async function recoverLocalBeautyPortfolio(items: BeautyPortfolioItem[], scope: BeautyWorkspaceScope) {
  assertBeautyWorkspaceScope(scope);
  if (!scope.key.startsWith("trusted:")) throw new Error("beauty_trusted_auth_required");
  // Prevalidate the whole pending batch before the first upload.
  const localFiles = items.map(item => item.imageUrl.startsWith("data:")
    ? decodeLocalBeautyPortfolioPhoto(item.imageUrl)
    : null);
  const recovered = [];
  for (const [index, item] of items.entries()) {
    assertBeautyWorkspaceScope(scope);
    const file = localFiles[index];
    if (!file) {
      if (item.imageUrl && !item.imageUrl.startsWith("https://")) throw new Error("beauty_portfolio_invalid_storage_url");
      recovered.push(item);
      continue;
    }
    const imageUrl = await uploadBeautyPortfolioPhoto(file, scope);
    assertBeautyWorkspaceScope(scope);
    recovered.push({ ...item, imageUrl });
  }
  return recovered;
}

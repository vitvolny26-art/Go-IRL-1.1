import { isDefaultBeautyShareTypography, normalizeBeautyShareTypography } from "../../api/_shared/beauty-share-typography.js";
import {
  getCurrentAuthIdentity,
  getCurrentUserKey,
  getCurrentUserRole,
  initializeTrustedAuth,
  isBrowserMockMode,
} from "../authSession";
import { getUserKey } from "../supabase";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import type { Language } from "../types";
import {
  beautyTranslationLanguages,
  type BeautyShareCard,
  type BeautyWorkspace,
} from "./beautySetupModel";
import {
  clearBeautyShareCardGeneratedBatch,
  getBeautyShareCardGeneratedBatch,
} from "./beautyShareCardBatchCache";
import { buildBeautyShareImageAssetKey } from "./beautyShareCardModel";
import {
  resolveBeautyShareCardServiceIdsForPersistence,
  restoreBeautyShareCardServiceIdsFromPersistence,
} from "./beautyShareCardServiceIdentity";
import { buildBeautySocialAssets } from "./beautySocialShareAssets";

const assetBucket = "beauty-share-assets";
const generatedBucket = "beauty-share-cards";
const templateVersion = 3;
const beautyShareUploadTimeoutMs = 10_000;
type ShareCardRevisionState = {
  expectedCardUpdatedAt: string | null;
  currentBackgroundObjectPath: string | null;
  currentLogoObjectPath: string | null;
  currentGeneratedObjectPath: string | null;
  currentSourceFingerprint: string;
};
const shareCardStates = new Map<string, ShareCardRevisionState>();
const stateFor = (scope: BeautyWorkspaceScope): ShareCardRevisionState => {
  assertBeautyWorkspaceScope(scope);
  let state = shareCardStates.get(scope.key);
  if (!state) {
    state = { expectedCardUpdatedAt: null, currentBackgroundObjectPath: null, currentLogoObjectPath: null,
      currentGeneratedObjectPath: null, currentSourceFingerprint: "" };
    shareCardStates.set(scope.key, state);
  }
  return state;
};

type ShareCardRow = { title_font?: string; description_font?: string; profile_id: string; template_version: number; card_status: BeautyShareCard["status"]; background_object_path: string | null; logo_object_path: string | null; generated_object_path: string | null; background_position_y: number; service_ids: string[] | null; source_fingerprint: string; error_message: string; generated_at: string | null; updated_at: string; };
type SaveRow = { save_status: "saved" | "conflict"; profile_id: string; card_status: BeautyShareCard["status"]; updated_at: string; };
type BeautyProfileIdentityRow = { services?: unknown };
const usesTrustedBeautyStorage = () => { const identity = getCurrentAuthIdentity(); return !isBrowserMockMode() && (identity?.source === "trusted-telegram" || identity?.source === "trusted-provider") && getCurrentUserRole() === "professional"; };
const ensureTrustedBeautyStorage = async (required: boolean) => { if (isBrowserMockMode()) return false; await initializeTrustedAuth(); if (usesTrustedBeautyStorage()) return true; if (required) throw new Error("beauty_share_trusted_auth_required"); return false; };
const dataUrlToBlob = async (value: string) => { const response = await fetch(value); if (!response.ok) throw new Error("beauty_share_data_url_decode_failed"); return response.blob(); };
const extensionForType = (type: string) => type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
const withUploadTimeout = async <T>(operation: PromiseLike<T>) => {
  let timer = 0;
  try {
    return await Promise.race([
      Promise.resolve(operation),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("beauty_share_upload_timeout")), beautyShareUploadTimeoutMs);
      }),
    ]);
  } finally {
    window.clearTimeout(timer);
  }
};
const uploadDataUrl = async (bucket: string, objectPrefix: string, value: string, existingPath: string | null, scope: BeautyWorkspaceScope) => {
  if (!value.startsWith("data:image/")) return existingPath;
  const blob = await dataUrlToBlob(value);
  const assetKey = buildBeautyShareImageAssetKey(value);
  const path = `${objectPrefix}/${assetKey}.${extensionForType(blob.type)}`;
  const { error } = await withUploadTimeout(beautyWorkspaceSupabase(scope).storage.from(bucket).upload(path, blob, { cacheControl: "31536000", contentType: blob.type || "image/jpeg", upsert: true }));
  if (error) throw error;
  return path;
};
const uploadCanonicalJpeg = async (path: string, value: string, scope: BeautyWorkspaceScope) => { if (!value.startsWith("data:image/jpeg")) throw new Error("beauty_share_card_batch_invalid"); const blob = await dataUrlToBlob(value); if (blob.type !== "image/jpeg") throw new Error("beauty_share_card_batch_invalid"); const { error } = await withUploadTimeout(beautyWorkspaceSupabase(scope).storage.from(generatedBucket).upload(path, blob, { cacheControl: "31536000", contentType: "image/jpeg", upsert: true })); if (error) throw error; return path; };
const signedAssetUrl = async (path: string | null, scope: BeautyWorkspaceScope) => { if (!path) return ""; const { data, error } = await beautyWorkspaceSupabase(scope).storage.from(assetBucket).createSignedUrl(path, 60 * 60); if (error) throw error; return data.signedUrl; };
const generatedPublicUrl = (path: string | null, scope: BeautyWorkspaceScope) => path ? beautyWorkspaceSupabase(scope).storage.from(generatedBucket).getPublicUrl(path).data.publicUrl : "";
const localizedGeneratedPath = (path: string | null, language: Language) => path?.replace(/\/telegram\/(?:ru|uk|cs|en|pl|sk)\.jpg$/, `/telegram/${language}.jpg`) || path;
const canonicalBatchPath = (prefix: string, fingerprint: string, language: string) => `${prefix}/generated/${fingerprint}/telegram/${language}.jpg`;
const loadBeautyServiceIdentitySource = async (scope: BeautyWorkspaceScope) => {
  const result = await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_profile_v3");
  if (result.error) {
    if (result.error.code === "PGRST202" || result.error.message?.includes("Could not find the function")) return null;
    throw result.error;
  }
  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as BeautyProfileIdentityRow | undefined;
  return row?.services ?? null;
};

export const loadRemoteBeautyShareCard = async (workspace: BeautyWorkspace, language: Language, scope = captureBeautyWorkspaceScope()): Promise<BeautyWorkspace> => {
  assertBeautyWorkspaceScope(scope);
  const trusted = await ensureTrustedBeautyStorage(false);
  assertBeautyWorkspaceScope(scope);
  if (!trusted) return workspace;
  const state = stateFor(scope);
  const typedResult = await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_share_card_v2");
  assertBeautyWorkspaceScope(scope);
  const result = typedResult.error?.code === "PGRST202"
    ? await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_share_card")
    : typedResult;
  assertBeautyWorkspaceScope(scope);
  if (result.error) { if (result.error.code === "PGRST202") return workspace; throw result.error; }
  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as ShareCardRow | undefined;
  if (!row) { state.expectedCardUpdatedAt = null; state.currentBackgroundObjectPath = null; state.currentLogoObjectPath = null; state.currentGeneratedObjectPath = null; state.currentSourceFingerprint = ""; return workspace; }
  state.expectedCardUpdatedAt = row.updated_at; state.currentBackgroundObjectPath = row.background_object_path; state.currentLogoObjectPath = row.logo_object_path; state.currentGeneratedObjectPath = row.generated_object_path; state.currentSourceFingerprint = row.source_fingerprint || "";
  const serviceIdentitySource = Array.isArray(row.service_ids)
    ? await loadBeautyServiceIdentitySource(scope).catch(() => null)
    : null;
  assertBeautyWorkspaceScope(scope);
  const serviceIds = Array.isArray(row.service_ids)
    ? restoreBeautyShareCardServiceIdsFromPersistence(row.service_ids, serviceIdentitySource)
    : workspace.shareCard.serviceIds;
  const [backgroundImageDataUrl, logoImageDataUrl] = await Promise.all([signedAssetUrl(row.background_object_path, scope), signedAssetUrl(row.logo_object_path, scope)]);
  assertBeautyWorkspaceScope(scope);
  return { ...workspace, shareCard: { ...workspace.shareCard, ...normalizeBeautyShareTypography({ titleFont: row.title_font, descriptionFont: row.description_font }), enabled: row.card_status !== "deleted", backgroundImageDataUrl, logoImageDataUrl, backgroundPositionY: row.background_position_y, serviceIds, status: row.card_status, generatedImageDataUrl: generatedPublicUrl(localizedGeneratedPath(row.generated_object_path, language), scope), generatedAt: row.generated_at || "", sourceFingerprint: row.source_fingerprint || "", errorMessage: row.error_message || "" } };
};

export const saveRemoteBeautyShareCard = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const trusted = await ensureTrustedBeautyStorage(true);
  assertBeautyWorkspaceScope(scope);
  if (!trusted) return;
  const state = stateFor(scope);
  const sessionUserKey = getCurrentUserKey();
  const userKey = getUserKey();
  if (!userKey || userKey === "unauthenticated" || sessionUserKey !== userKey) throw new Error("beauty_share_owner_identity_mismatch");
  const prefix = `${userKey}/beauty-share-card`; const card = workspace.shareCard;
  const serviceIdentitySource = card.serviceIds.length > 0 ? await loadBeautyServiceIdentitySource(scope) : null;
  assertBeautyWorkspaceScope(scope);
  const serviceIds = resolveBeautyShareCardServiceIdsForPersistence(card.serviceIds, serviceIdentitySource);
  const [backgroundObjectPath, logoObjectPath] = await Promise.all([
    uploadDataUrl(assetBucket, `${prefix}/background`, card.backgroundImageDataUrl, card.backgroundImageDataUrl ? state.currentBackgroundObjectPath : null, scope),
    uploadDataUrl(assetBucket, `${prefix}/logo`, card.logoImageDataUrl, card.logoImageDataUrl ? state.currentLogoObjectPath : null, scope),
  ]);

  assertBeautyWorkspaceScope(scope);
  let generatedObjectPath = card.status === "deleted" ? null : state.currentGeneratedObjectPath;
  if (card.status !== "deleted") {
    const generatedBatch = getBeautyShareCardGeneratedBatch(card.sourceFingerprint);
    if (generatedBatch) {
      const uploaded = await Promise.all(beautyTranslationLanguages.map((language) =>
        uploadCanonicalJpeg(canonicalBatchPath(prefix, card.sourceFingerprint, language), generatedBatch[language], scope)));
      assertBeautyWorkspaceScope(scope);
      generatedObjectPath = uploaded[beautyTranslationLanguages.indexOf("en")];
    } else if (!generatedObjectPath || state.currentSourceFingerprint !== card.sourceFingerprint) {
      throw new Error("beauty_share_card_batch_missing");
    }
  }

  assertBeautyWorkspaceScope(scope);
  const args = { p_template_version: templateVersion, p_status: card.status, p_background_object_path: backgroundObjectPath, p_logo_object_path: logoObjectPath, p_generated_object_path: generatedObjectPath, p_background_position_y: card.backgroundPositionY, p_service_ids: serviceIds, p_source_fingerprint: card.sourceFingerprint, p_error_message: card.errorMessage, p_generated_at: card.generatedAt || null, p_expected_updated_at: state.expectedCardUpdatedAt };
  const typography = normalizeBeautyShareTypography(card);
  const typedResult = await beautyWorkspaceSupabase(scope).rpc("save_my_beauty_share_card_v2", {
    ...args, p_title_font: typography.titleFont, p_description_font: typography.descriptionFont,
  });
  assertBeautyWorkspaceScope(scope);
  if (typedResult.error?.code === "PGRST202" && !isDefaultBeautyShareTypography(typography)) {
    throw new Error("beauty_share_typography_rpc_missing");
  }
  const result = typedResult.error?.code === "PGRST202"
    ? await beautyWorkspaceSupabase(scope).rpc("save_my_beauty_share_card", args)
    : typedResult;
  assertBeautyWorkspaceScope(scope);
  if (result.error) { if (result.error.code === "PGRST202") throw new Error("beauty_share_card_rpc_missing"); throw result.error; }
  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as SaveRow | undefined;
  if (!row) throw new Error("beauty_share_card_save_empty_response"); if (row.save_status === "conflict") throw new Error("beauty_share_card_conflict");
  state.expectedCardUpdatedAt = row.updated_at; state.currentBackgroundObjectPath = backgroundObjectPath; state.currentLogoObjectPath = logoObjectPath; state.currentGeneratedObjectPath = generatedObjectPath; state.currentSourceFingerprint = card.sourceFingerprint;
  clearBeautyShareCardGeneratedBatch();

  if (card.status !== "deleted") {
    void (async () => {
      const socialAssets = await buildBeautySocialAssets(workspace);
      assertBeautyWorkspaceScope(scope);
      await Promise.all(socialAssets.map(async ({ language, variant, blob }) => {
        assertBeautyWorkspaceScope(scope);
        const path = `${prefix}/social/${variant}/${language}.jpg`;
        const { error } = await withUploadTimeout(beautyWorkspaceSupabase(scope).storage.from(generatedBucket).upload(path, blob, { cacheControl: "3600", contentType: "image/jpeg", upsert: true }));
        if (error) throw error;
      }));
    })().catch((error: unknown) => {
      console.warn("beauty_share_social_sync_failed", error instanceof Error ? error.message : "unknown");
    });
  }
};

export const resetRemoteBeautyShareCardState = (scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  shareCardStates.delete(scope.key);
  clearBeautyShareCardGeneratedBatch();
};

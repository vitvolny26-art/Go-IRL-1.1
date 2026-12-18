import { getCurrentAuthIdentity, isBrowserMockMode } from "../authSession";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { profileAvatarBucket } from "../profileAvatar";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import {
  getBeautyWorkspaceServerRevision,
  loadBeautyWorkspace as loadBeautyWorkspaceBase,
  resetBeautyWorkspace as resetBeautyWorkspaceBase,
  saveBeautyWorkspace as saveBeautyWorkspaceBase,
  updateBeautyPublicSlug,
} from "./beautyWorkspaceRepository";
import {
  loadRemoteBeautyShareCard,
  resetRemoteBeautyShareCardState,
  saveRemoteBeautyShareCard,
} from "./beautyShareCardRepository";
import { buildBeautyShareCardFingerprint } from "./beautyShareCardModel";
import { createBeautyWorkspaceSaveQueue } from "./beautyWorkspaceSaveQueue";
import {
  clearLocalBeautyWorkspaceDraft,
  hasLocalBeautyWorkspaceDraft,
  markLocalBeautyWorkspaceDraft,
  saveLocalBeautyWorkspace,
} from "./beautyWorkspaceLocalStorage";
import type { Language } from "../types";
import type { BeautyWorkspace } from "./beautySetupModel";

export const beautyShareCardPersistenceEvent = "go-irl-beauty-share-card-persistence";

export type BeautyShareCardPersistenceDetail = {
  sourceFingerprint: string;
  status: "ready" | "error";
  errorMessage: string;
};

const dispatchBeautyShareCardPersistence = (detail: BeautyShareCardPersistenceDetail) => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<BeautyShareCardPersistenceDetail>(beautyShareCardPersistenceEvent, { detail }));
};

const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(reader.error || new Error("beauty_avatar_read_failed"));
  reader.onload = () => resolve(String(reader.result || ""));
  reader.readAsDataURL(blob);
});

export const loadBeautyProfileAvatarDataUrl = async (scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  if (isBrowserMockMode()) return "";
  const identity = getCurrentAuthIdentity();
  if (!identity || (identity.source !== "trusted-telegram" && identity.source !== "trusted-provider")) return "";

  const profileResult = await beautyWorkspaceSupabase(scope)
    .from("user_profiles")
    .select("avatar_path")
    .eq("user_key", identity.user.userKey)
    .maybeSingle();
  assertBeautyWorkspaceScope(scope);
  if (profileResult.error) throw profileResult.error;

  const avatarPath = typeof profileResult.data?.avatar_path === "string"
    ? profileResult.data.avatar_path.trim()
    : "";
  if (!avatarPath) return "";

  const download = await beautyWorkspaceSupabase(scope).storage.from(profileAvatarBucket).download(avatarPath);
  assertBeautyWorkspaceScope(scope);
  if (download.error) throw download.error;
  if (!download.data) throw new Error("beauty_avatar_download_empty");
  const dataUrl = await blobToDataUrl(download.data);
  assertBeautyWorkspaceScope(scope);
  return dataUrl;
};

export const prepareBeautyWorkspaceForPersistence = (workspace: BeautyWorkspace) => {
  const card = workspace.shareCard;
  if (
    !card.enabled
    || card.status !== "updating"
    || !card.generatedImageDataUrl
    || !card.sourceFingerprint
  ) return workspace;

  return {
    ...workspace,
    shareCard: {
      ...card,
      status: "ready" as const,
      errorMessage: "",
    },
  };
};

const reconcilePersistedShareCardWithDraft = (
  draftWorkspace: BeautyWorkspace,
  remoteWorkspace: BeautyWorkspace,
) => {
  const remoteCard = remoteWorkspace.shareCard;
  if (
    remoteCard.status !== "ready"
    || !remoteCard.generatedImageDataUrl
    || remoteCard.sourceFingerprint !== buildBeautyShareCardFingerprint(draftWorkspace)
  ) return draftWorkspace;

  return {
    ...draftWorkspace,
    shareCard: remoteCard,
  };
};

export const loadBeautyWorkspace = async (language: Language = "en", scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const workspace = await loadBeautyWorkspaceBase(language, scope);
  const hasDraft = await hasLocalBeautyWorkspaceDraft(scope);
  assertBeautyWorkspaceScope(scope);
  const remoteWorkspace = await loadRemoteBeautyShareCard(workspace, language, scope).catch((error: unknown) => {
    if (hasDraft) return workspace;
    throw error;
  });
  assertBeautyWorkspaceScope(scope);
  const withShareCard = hasDraft
    ? reconcilePersistedShareCardWithDraft(workspace, remoteWorkspace)
    : remoteWorkspace;
  if (withShareCard.shareCard.logoImageDataUrl) return withShareCard;

  const avatarDataUrl = await loadBeautyProfileAvatarDataUrl(scope).catch(() => "");
  assertBeautyWorkspaceScope(scope);
  if (!avatarDataUrl) return withShareCard;

  return {
    ...withShareCard,
    shareCard: {
      ...withShareCard.shareCard,
      logoImageDataUrl: avatarDataUrl,
      ...(withShareCard.shareCard.enabled
        ? { status: "updating" as const, sourceFingerprint: "", errorMessage: "" }
        : {}),
    },
  };
};

export const saveBeautyWorkspaceDraft = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  await saveLocalBeautyWorkspace(workspace, scope);
  assertBeautyWorkspaceScope(scope);
  await markLocalBeautyWorkspaceDraft(getBeautyWorkspaceServerRevision(scope), scope);
};

export const hasBeautyWorkspaceDraft = hasLocalBeautyWorkspaceDraft;
export const clearBeautyWorkspaceDraft = clearLocalBeautyWorkspaceDraft;

const saveBeautyWorkspaceProfileNow = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  await saveBeautyWorkspaceBase(workspace, scope);
  assertBeautyWorkspaceScope(scope);
};

const saveBeautyShareCardNow = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const persistedWorkspace = prepareBeautyWorkspaceForPersistence(workspace);
  const confirmsGeneratedCard = persistedWorkspace !== workspace;
  const sourceFingerprint = workspace.shareCard.sourceFingerprint;

  try {
    await saveRemoteBeautyShareCard(persistedWorkspace, scope);
    assertBeautyWorkspaceScope(scope);
    if (confirmsGeneratedCard) {
      await saveLocalBeautyWorkspace(persistedWorkspace, scope);
      assertBeautyWorkspaceScope(scope);
      dispatchBeautyShareCardPersistence({ sourceFingerprint, status: "ready", errorMessage: "" });
    }
  } catch (error) {
    assertBeautyWorkspaceScope(scope);
    if (confirmsGeneratedCard) {
      const errorMessage = error instanceof Error ? error.message : "beauty_share_card_save_failed";
      const failedWorkspace: BeautyWorkspace = {
        ...workspace,
        shareCard: { ...workspace.shareCard, status: "error", errorMessage },
      };
      await saveLocalBeautyWorkspace(failedWorkspace, scope).catch(() => undefined);
      assertBeautyWorkspaceScope(scope);
      dispatchBeautyShareCardPersistence({ sourceFingerprint, status: "error", errorMessage });
    }
    throw error;
  }
};

const enqueueBeautyWorkspaceProfileSave = createBeautyWorkspaceSaveQueue(saveBeautyWorkspaceProfileNow);
const enqueueBeautyShareCardSave = createBeautyWorkspaceSaveQueue(saveBeautyShareCardNow);

export const saveBeautyWorkspaceProfile = (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) =>
  enqueueBeautyWorkspaceProfileSave(workspace, scope);

export const saveBeautyShareCard = (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) =>
  enqueueBeautyShareCardSave(workspace, scope);

export const saveBeautyWorkspace = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  try {
    await saveBeautyWorkspaceProfile(workspace, scope);
  } catch (error) {
    assertBeautyWorkspaceScope(scope);
    await saveBeautyShareCard(workspace, scope).catch(() => undefined);
    throw error;
  }
  assertBeautyWorkspaceScope(scope);
  await saveBeautyShareCard(workspace, scope);
};

export const resetBeautyWorkspace = async (scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  resetRemoteBeautyShareCardState(scope);
  await resetBeautyWorkspaceBase(scope);
};

export { updateBeautyPublicSlug };
export { beautyStorageMetadata } from "./beautyWorkspaceLocalStorage";

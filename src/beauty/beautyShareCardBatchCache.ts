import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import type { BeautyContentLanguage } from "./beautySetupModel";
import { assertBeautyWorkspaceScope, captureBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";

export type BeautyShareCardGeneratedBatch = Record<BeautyContentLanguage, string>;

const generatedBatches = new Map<string, { fingerprint: string; images: BeautyShareCardGeneratedBatch }>();

export const cacheBeautyShareCardGeneratedBatch = (
  fingerprint: string,
  images: BeautyShareCardGeneratedBatch,
  scope: BeautyWorkspaceScope,
) => {
  assertBeautyWorkspaceScope(scope);
  generatedBatches.set(scope.key, { fingerprint, images });
};

export const getBeautyShareCardGeneratedBatch = (fingerprint: string) => {
  const scope = captureBeautyWorkspaceScope();
  const cached = generatedBatches.get(scope.key);
  return cached?.fingerprint === fingerprint ? cached.images : null;
};

export const clearBeautyShareCardGeneratedBatch = () => {
  const scope = captureBeautyWorkspaceScope();
  generatedBatches.delete(scope.key);
};

import type { Language } from "../types";
import { beautyWorkspaceScopedKeys, type BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { assertBeautyWorkspaceScope, captureBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import {
  BEAUTY_SCHEMA_VERSION,
  createDefaultBeautyWorkspace,
  upgradeBeautyWorkspace,
  type BeautyWorkspace,
} from "./beautySetupModel";

const databaseName = "go-irl-beauty";
const storeName = "workspace";
const workspaceKey = "primary"; // Historical unowned key: intentionally never read or migrated.
const recoveryStorageKey = "go-irl-beauty-workspace-v2";
const draftStateKey = "draft-state";
const draftStateRecoveryStorageKey = "go-irl-beauty-workspace-draft-v1";
let saveQueue: Promise<unknown> = Promise.resolve();
let draftStateQueue: Promise<unknown> = Promise.resolve();

export type BeautyWorkspaceDraftState = {
  dirty: boolean;
  baseUpdatedAt: string | null;
  updatedAt: string;
};

const openDatabase = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const request = indexedDB.open(databaseName, BEAUTY_SCHEMA_VERSION);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (!database.objectStoreNames.contains(storeName)) database.createObjectStore(storeName);
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error("Beauty IndexedDB is unavailable."));
});

const runTransaction = async <T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>, scope: BeautyWorkspaceScope) => {
  assertBeautyWorkspaceScope(scope);
  const database = await openDatabase();
  try {
    const result = await new Promise<T>((resolve, reject) => {
      assertBeautyWorkspaceScope(scope);
      const transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Beauty workspace operation failed."));
      transaction.onabort = () => reject(transaction.error || new Error("Beauty workspace transaction was aborted."));
    });
    assertBeautyWorkspaceScope(scope);
    return result;
  } finally {
    database.close();
  }
};

const readRecoverySnapshot = (language: Language, key: string): BeautyWorkspace | undefined => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "null") as unknown;
    return upgradeBeautyWorkspace(parsed, language);
  } catch {
    return undefined;
  }
};

const newestWorkspace = (first?: BeautyWorkspace, second?: BeautyWorkspace) => {
  if (!first) return second;
  if (!second) return first;
  return first.updatedAt >= second.updatedAt ? first : second;
};

export const loadLocalBeautyWorkspace = async (language: Language = "en", scope = captureBeautyWorkspaceScope()): Promise<BeautyWorkspace> => {
  assertBeautyWorkspaceScope(scope);
  const keys = beautyWorkspaceScopedKeys(scope);
  const recovery = readRecoverySnapshot(language, keys.recovery);
  if (typeof indexedDB === "undefined") return recovery || createDefaultBeautyWorkspace(language);
  const stored = await runTransaction<unknown>("readonly", (store) => store.get(keys.workspace), scope);
  const upgradedStored = upgradeBeautyWorkspace(stored, language);
  const workspace = newestWorkspace(upgradedStored, recovery) || createDefaultBeautyWorkspace(language);
  if (upgradedStored && (stored as { schemaVersion?: number } | undefined)?.schemaVersion !== BEAUTY_SCHEMA_VERSION) {
    await saveLocalBeautyWorkspace(workspace, scope);
  }
  assertBeautyWorkspaceScope(scope);
  return workspace;
};

export const saveLocalBeautyWorkspace = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const keys = beautyWorkspaceScopedKeys(scope);
  const snapshot = { ...workspace, schemaVersion: BEAUTY_SCHEMA_VERSION, updatedAt: new Date().toISOString() };
  const saveRecovery = () => {
    assertBeautyWorkspaceScope(scope);
    try { localStorage.setItem(keys.recovery, JSON.stringify(snapshot)); }
    catch { /* IndexedDB is the primary store. */ }
  };
  if (typeof indexedDB === "undefined") { saveRecovery(); return; }
  saveQueue = saveQueue.catch(() => undefined).then(async () => {
    assertBeautyWorkspaceScope(scope);
    try {
      await runTransaction<IDBValidKey>("readwrite", (store) => store.put(snapshot, keys.workspace), scope);
    } catch (error) {
      // Preserve recovery when IDB fails, never when the session has changed.
      assertBeautyWorkspaceScope(scope);
      saveRecovery();
      throw error;
    }
    saveRecovery();
  });
  await saveQueue;
};

const normalizeDraftState = (value: unknown): BeautyWorkspaceDraftState | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Partial<BeautyWorkspaceDraftState>;
  if (typeof candidate.dirty !== "boolean" || typeof candidate.updatedAt !== "string") return undefined;
  return {
    dirty: candidate.dirty,
    baseUpdatedAt: typeof candidate.baseUpdatedAt === "string" ? candidate.baseUpdatedAt : null,
    updatedAt: candidate.updatedAt,
  };
};

const readRecoveryDraftState = (key: string) => {
  try {
    return normalizeDraftState(JSON.parse(localStorage.getItem(key) || "null"));
  } catch {
    return undefined;
  }
};

const newestDraftState = (first?: BeautyWorkspaceDraftState, second?: BeautyWorkspaceDraftState) => {
  if (!first) return second;
  if (!second) return first;
  return first.updatedAt >= second.updatedAt ? first : second;
};

export const loadLocalBeautyWorkspaceDraftState = async (scope = captureBeautyWorkspaceScope()): Promise<BeautyWorkspaceDraftState | undefined> => {
  assertBeautyWorkspaceScope(scope);
  const keys = beautyWorkspaceScopedKeys(scope);
  const recovery = readRecoveryDraftState(keys.draftRecovery);
  if (typeof indexedDB === "undefined") return recovery;
  const stored = normalizeDraftState(await runTransaction<unknown>("readonly", (store) => store.get(keys.draft), scope));
  return newestDraftState(stored, recovery);
};

const writeLocalBeautyWorkspaceDraftState = async (dirty: boolean, baseUpdatedAt: string | null, scope: BeautyWorkspaceScope) => {
  assertBeautyWorkspaceScope(scope);
  const keys = beautyWorkspaceScopedKeys(scope);
  const state: BeautyWorkspaceDraftState = { dirty, baseUpdatedAt, updatedAt: new Date().toISOString() };
  const saveRecovery = () => {
    assertBeautyWorkspaceScope(scope);
    try { localStorage.setItem(keys.draftRecovery, JSON.stringify(state)); }
    catch { /* IndexedDB is the primary store. */ }
  };
  if (typeof indexedDB !== "undefined") {
    try {
      await runTransaction<IDBValidKey>("readwrite", (store) => store.put(state, keys.draft), scope);
    } catch (error) {
      assertBeautyWorkspaceScope(scope);
      saveRecovery();
      throw error;
    }
  }
  saveRecovery();
  return state;
};

const enqueueDraftStateMutation = <T>(mutation: () => Promise<T>): Promise<T> => {
  const queued = draftStateQueue.catch(() => undefined).then(mutation);
  draftStateQueue = queued.then(() => undefined, () => undefined);
  return queued;
};

export const markLocalBeautyWorkspaceDraft = (baseUpdatedAt: string | null, scope = captureBeautyWorkspaceScope()) =>
  enqueueDraftStateMutation(async () => {
    const current = await loadLocalBeautyWorkspaceDraftState(scope);
    return current?.dirty ? current : writeLocalBeautyWorkspaceDraftState(true, baseUpdatedAt, scope);
  });

export const rebaseLocalBeautyWorkspaceDraft = (baseUpdatedAt: string | null, scope = captureBeautyWorkspaceScope()) =>
  enqueueDraftStateMutation(async () => {
    const current = await loadLocalBeautyWorkspaceDraftState(scope);
    return current?.dirty ? writeLocalBeautyWorkspaceDraftState(true, baseUpdatedAt, scope) : current;
  });

export const clearLocalBeautyWorkspaceDraft = (scope = captureBeautyWorkspaceScope()) =>
  enqueueDraftStateMutation(() => writeLocalBeautyWorkspaceDraftState(false, null, scope));

/** Preserve incompatible device data separately before switching to the owner’s canonical profile. */
export const archiveLocalBeautyWorkspaceConflict = async (workspace: BeautyWorkspace, draft: BeautyWorkspaceDraftState | undefined, scope: BeautyWorkspaceScope) => {
  assertBeautyWorkspaceScope(scope);
  const key = `conflict:${scope.key}:${encodeURIComponent(workspace.updatedAt)}:${encodeURIComponent(draft?.updatedAt ?? "")}`;
  const snapshot = { workspace, draft, archivedAt: new Date().toISOString() };
  if (typeof indexedDB !== "undefined") {
    try {
      await runTransaction<IDBValidKey>("readwrite", store => store.put(snapshot, key), scope);
      return;
    } catch { assertBeautyWorkspaceScope(scope); }
  }
  // Never replace the active draft unless at least one durable backup succeeds.
  localStorage.setItem(`go-irl-beauty-${key}`, JSON.stringify(snapshot));
  assertBeautyWorkspaceScope(scope);
};

export const hasLocalBeautyWorkspaceDraft = async (scope = captureBeautyWorkspaceScope()) =>
  Boolean((await loadLocalBeautyWorkspaceDraftState(scope))?.dirty);

export const resetLocalBeautyWorkspace = async (scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const keys = beautyWorkspaceScopedKeys(scope);
  // Wait for earlier writes before removing recovery data, otherwise they can resurrect it.
  await saveQueue.catch(() => undefined);
  await draftStateQueue.catch(() => undefined);
  assertBeautyWorkspaceScope(scope);
  try {
    localStorage.removeItem(keys.recovery);
    localStorage.removeItem(keys.draftRecovery);
  } catch {
    // Continue with IndexedDB reset when localStorage is unavailable.
  }
  if (typeof indexedDB === "undefined") return;
  await runTransaction<undefined>("readwrite", (store) => store.delete(keys.workspace), scope);
  await runTransaction<undefined>("readwrite", (store) => store.delete(keys.draft), scope);
};

export const beautyStorageMetadata = {
  databaseName,
  storeName,
  workspaceKey,
  recoveryStorageKey,
  draftStateKey,
  draftStateRecoveryStorageKey,
  schemaVersion: BEAUTY_SCHEMA_VERSION,
} as const;

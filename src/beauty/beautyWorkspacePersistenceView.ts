export type BeautyWorkspaceStorageMode = "local" | "server";
export type BeautyWorkspacePersistenceStatus = "local-only" | "pending" | "syncing" | "error" | "synced";

export const resolveBeautyWorkspacePersistenceView = (
  mode: BeautyWorkspaceStorageMode,
  dirty: boolean,
  busy: boolean,
  failed: boolean,
): { mode: BeautyWorkspaceStorageMode; status: BeautyWorkspacePersistenceStatus } => ({
  mode,
  status: failed ? "error" : busy ? "syncing" : mode === "local" ? "local-only" : dirty ? "pending" : "synced",
});

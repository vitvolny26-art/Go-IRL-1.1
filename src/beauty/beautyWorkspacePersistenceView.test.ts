import { describe, expect, it } from "vitest";
import { resolveBeautyWorkspacePersistenceView } from "./beautyWorkspacePersistenceView";

describe("MASTER007 workspace persistence presentation", () => {
  it("never labels local-only storage as server synced", () => {
    expect(resolveBeautyWorkspacePersistenceView("local", false, false, false)).toEqual({ mode: "local", status: "local-only" });
  });
  it("marks an uncommitted draft pending even with trusted storage", () => {
    expect(resolveBeautyWorkspacePersistenceView("server", true, false, false).status).toBe("pending");
  });
  it("marks a server save as syncing", () => {
    expect(resolveBeautyWorkspacePersistenceView("server", true, true, false).status).toBe("syncing");
  });
  it("preserves error precedence over a stale saved label", () => {
    expect(resolveBeautyWorkspacePersistenceView("server", true, false, true).status).toBe("error");
  });
  it("marks a clean server workspace as synced", () => {
    expect(resolveBeautyWorkspacePersistenceView("server", false, false, false).status).toBe("synced");
  });
});

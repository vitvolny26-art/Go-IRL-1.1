import type { BeautyWorkspace } from "./beautySetupModel";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";

type BeautyWorkspaceSaver = (workspace: BeautyWorkspace, scope?: BeautyWorkspaceScope) => Promise<void>;

export function createBeautyWorkspaceSaveQueue(save: BeautyWorkspaceSaver) {
  let tail: Promise<void> = Promise.resolve();

  return (workspace: BeautyWorkspace, scope?: BeautyWorkspaceScope) => {
    const task = tail
      .catch(() => undefined)
      .then(() => {
        if (scope) assertBeautyWorkspaceScope(scope);
        return save(workspace, scope);
      });

    tail = task.then(() => undefined, () => undefined);
    return task;
  };
}

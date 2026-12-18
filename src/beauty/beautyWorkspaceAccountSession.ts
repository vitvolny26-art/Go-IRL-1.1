import { getCurrentAuthIdentity, isBrowserMockMode, readAuthUserKey, trustedAuthSessionChangedEvent } from "../authSession";
import { createBeautyWorkspaceAccountScope, type BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";

const accountScope = createBeautyWorkspaceAccountScope();
if (typeof window !== "undefined") {
  // Invalidate even on same-user reauthentication: A -> B -> A must not revive old async work.
  window.addEventListener(trustedAuthSessionChangedEvent, () => accountScope.invalidate());
}

const syncAccountScope = () => {
  const identity = getCurrentAuthIdentity();
  const source = isBrowserMockMode()
    ? "mock" as const
    : identity?.source === "trusted-telegram" || identity?.source === "trusted-provider"
      ? "trusted" as const
      : null;
  return accountScope.bind(identity ? readAuthUserKey(identity) : null, source);
};

export const captureBeautyWorkspaceScope = (): BeautyWorkspaceScope => {
  syncAccountScope();
  return accountScope.capture();
};
export const assertBeautyWorkspaceScope = (scope: BeautyWorkspaceScope): void => {
  syncAccountScope();
  accountScope.assert(scope);
};

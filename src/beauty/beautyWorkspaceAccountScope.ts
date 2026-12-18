/** Session-bound, account-owned client cache scope. This is isolation, not an authorization boundary. */
export type BeautyWorkspaceScope = Readonly<{ key: string; generation: number }>;

export function createBeautyWorkspaceAccountScope() {
  let current: BeautyWorkspaceScope | undefined;
  let generation = 0;
  return {
    bind(userKey: string | null, source: "trusted" | "mock" | null): BeautyWorkspaceScope | undefined {
      const user = userKey?.trim();
      const key = source && user ? `${source}:${encodeURIComponent(user)}` : null;
      if (key !== current?.key) current = key ? Object.freeze({ key, generation: ++generation }) : (generation++, undefined);
      return current;
    },
    invalidate(): void { generation++; current = undefined; },
    capture(): BeautyWorkspaceScope {
      if (!current) throw new Error("beauty_scope_missing");
      return current;
    },
    assert(scope: BeautyWorkspaceScope): void {
      if (current !== scope) throw new Error("beauty_scope_changed");
    },
  };
}

export function beautyWorkspaceScopedKeys(scope: BeautyWorkspaceScope) {
  if (!/^(?:trusted|mock):.+$/.test(scope.key)) throw new Error("beauty_scope_missing");
  return {
    workspace: `primary:${scope.key}`,
    draft: `draft-state:${scope.key}`,
    recovery: `go-irl-beauty-workspace-v2:${scope.key}`,
    draftRecovery: `go-irl-beauty-workspace-draft-v1:${scope.key}`,
  } as const;
}

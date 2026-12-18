import { describe, expect, it } from "vitest";
import { beautyWorkspaceScopedKeys, createBeautyWorkspaceAccountScope } from "./beautyWorkspaceAccountScope";

describe("GROOMING026 ISO-01–ISO-07 account ownership", () => {
  it("separates trusted accounts, revisions and the four local storage namespaces", () => {
    const account = createBeautyWorkspaceAccountScope();
    const a = account.bind("telegram:100", "trusted")!;
    const aKeys = beautyWorkspaceScopedKeys(a);
    const b = account.bind("telegram:200", "trusted")!;
    const bKeys = beautyWorkspaceScopedKeys(b);
    expect(Object.keys(aKeys)).toEqual(["workspace", "draft", "recovery", "draftRecovery"]);
    for (const key of Object.keys(aKeys) as Array<keyof typeof aKeys>) expect(aKeys[key]).not.toBe(bKeys[key]);
    expect(() => account.assert(a)).toThrow("beauty_scope_changed");
    const aAgain = account.bind("telegram:100", "trusted")!;
    expect(aAgain).not.toBe(a);
    expect(() => account.assert(a)).toThrow("beauty_scope_changed");
  });

  it("does not adopt unowned legacy cache and separates mock from trusted", () => {
    const account = createBeautyWorkspaceAccountScope();
    const trusted = beautyWorkspaceScopedKeys(account.bind("telegram:100", "trusted")!);
    const mock = beautyWorkspaceScopedKeys(account.bind("telegram:100", "mock")!);
    expect(mock.workspace).not.toBe(trusted.workspace);
    expect(trusted.workspace).not.toBe("primary");
    expect(mock.recovery).not.toBe("go-irl-beauty-workspace-v2");
    expect(mock.draft).not.toBe("draft-state");
  });

  it("fails closed without account identity and rejects invalidated in-flight scope", () => {
    const account = createBeautyWorkspaceAccountScope();
    expect(account.bind(null, "trusted")).toBeUndefined();
    expect(() => account.capture()).toThrow("beauty_scope_missing");
    const original = account.bind("a", "trusted")!;
    account.invalidate();
    expect(() => account.assert(original)).toThrow("beauty_scope_changed");
    expect(account.bind("a", "trusted")).not.toBe(original);
  });
});

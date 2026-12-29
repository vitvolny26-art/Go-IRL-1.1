import { describe, expect, it } from "vitest";
import { isBeautyWorkspaceOwnerTransferToken, isMaster001OwnerRequestId } from "./beautyWorkspaceOwnerTransfer";

describe("Beauty workspace owner transfer token", () => {
  it("accepts the 32-byte base64url token shape", () => {
    expect(isBeautyWorkspaceOwnerTransferToken("A".repeat(43))).toBe(true);
  });

  it("rejects malformed or prefixed values", () => {
    expect(isBeautyWorkspaceOwnerTransferToken("A".repeat(42))).toBe(false);
    expect(isBeautyWorkspaceOwnerTransferToken(`ot_${"A".repeat(43)}`)).toBe(false);
    expect(isBeautyWorkspaceOwnerTransferToken(`${"A".repeat(42)}+`)).toBe(false);
  });
});

describe("MASTER001 recipient-bound request locator", () => {
  it("recognizes UUID not bearer token", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(isMaster001OwnerRequestId(id)).toBe(true);
    expect(isBeautyWorkspaceOwnerTransferToken(id)).toBe(false);
    expect(isMaster001OwnerRequestId("A".repeat(43))).toBe(false);
    expect(isMaster001OwnerRequestId(id + "/")).toBe(false);
  });
});

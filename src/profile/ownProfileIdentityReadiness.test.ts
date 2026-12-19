import { describe, expect, it } from "vitest";
import { getOwnProfileIdentityReadiness } from "./ownProfileIdentityReadiness";

describe("own profile identity readiness", () => {
  const first = {};
  const second = {};

  it("does not present a guest identity on the first render of an authenticated profile", () => {
    expect(getOwnProfileIdentityReadiness(true, first, null)).toBe("loading");
  });

  it("does not reuse the preceding profile or a failure when switching sources", () => {
    expect(getOwnProfileIdentityReadiness(true, second, { source: first, available: true })).toBe("loading");
    expect(getOwnProfileIdentityReadiness(true, second, { source: first, available: false })).toBe("loading");
  });

  it("shows the authenticated profile after a matching successful read", () => {
    expect(getOwnProfileIdentityReadiness(true, first, { source: first, available: true })).toBe("ready");
  });

  it("distinguishes a failed or missing profile from guest mode", () => {
    expect(getOwnProfileIdentityReadiness(true, first, { source: first, available: false })).toBe("unavailable");
  });

  it("does not change the existing guest mode", () => {
    expect(getOwnProfileIdentityReadiness(false, first, null)).toBe("ready");
  });
});

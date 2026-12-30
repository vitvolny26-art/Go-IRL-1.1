import { describe, expect, it } from "vitest";
import { rememberDomainTab, popDomainTab } from "./domainBackStack";
describe("domain tab Back", () => {
  it("backs through each previous tab, not launcher", () => {
    const stack = rememberDomainTab(rememberDomainTab([], "discover", "explore"), "explore", "profile");
    const first = popDomainTab(stack, "profile");
    expect(first).toEqual({ previous: "explore", stack: ["discover"] });
    expect(popDomainTab(first.stack, "explore")).toEqual({ previous: "discover", stack: [] });
    expect(popDomainTab([], "discover").previous).toBeNull();
  });
  it("ignores repeated current tabs and bounds history", () => {
    expect(rememberDomainTab(["discover"], "explore", "explore")).toEqual(["discover"]);
    expect(popDomainTab(["discover", "explore"], "explore")).toEqual({previous:"discover",stack:[]});
    expect(rememberDomainTab(Array(25).fill("home"), "discover", "explore")).toHaveLength(20);
  });
});

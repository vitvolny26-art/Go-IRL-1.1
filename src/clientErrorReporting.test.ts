import { describe, expect, it, vi } from "vitest";
import {
  cleanErrorMessage,
  createErrorReporter,
  errorSource,
  isChunkLoadError,
  reportRoute,
  shouldReportError,
} from "./clientErrorReporting";

const context = () => ({ p_route: "/activities", p_surface: "web" as const, p_version: "abc1234" });

describe("client error reporting", () => {
  it("removes personal data from messages", () => {
    expect(cleanErrorMessage("Bad jan@example.com https://x.test/?t=1 3b172dd9-d5e2-4328-86a4-d4107a6359fc 420777123456"))
      .toBe("Bad [email] [url] [id] [n]");
  });

  it("keeps only the first path word", () => {
    expect(reportRoute("/beauty/jana-novakova")).toBe("/beauty");
    expect(reportRoute("/3b172dd9-d5e2-4328-86a4-d4107a6359fc")).toBe("/");
    expect(reportRoute("/")).toBe("/");
  });

  it("finds the first frame of our bundle", () => {
    const stack = "TypeError: x\n    at f (https://go-irl.fun/assets/App-go-irl-v0-Bk3_x-9a.js:12:3400)\n    at g (https://go-irl.fun/assets/vendor-react-go-irl-v0-AA.js:1:2)";
    expect(errorSource(stack)).toBe("App:12:3400");
    expect(errorSource("at f (chrome-extension://abc/x.js:1:2)")).toBe("");
    expect(errorSource(undefined)).toBe("");
  });

  it("ignores lost connection and browser noise, but not missing app files", () => {
    for (const message of ["TypeError: Failed to fetch", "TypeError: Load failed", "Script error.", "AbortError: aborted", "ResizeObserver loop limit exceeded", ""]) {
      expect(shouldReportError(message)).toBe(false);
    }
    const chunk = new TypeError("Failed to fetch dynamically imported module: https://go-irl.fun/assets/App.js");
    expect(shouldReportError(String(chunk))).toBe(true);
    expect(isChunkLoadError(chunk)).toBe(true);
    expect(isChunkLoadError(new Error("x is undefined"))).toBe(false);
  });

  it("sends each error once and stops after five", () => {
    const send = vi.fn();
    const report = createErrorReporter(send, context);
    report("error", "same");
    report("error", "same");
    expect(send).toHaveBeenCalledExactlyOnceWith({ p_kind: "error", p_message: "same", p_source: "", ...context() });
    for (const name of ["a", "b", "c", "d", "e", "f"]) report("rejection", name);
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("never throws", () => {
    const report = createErrorReporter(() => { throw new Error("offline"); }, context);
    expect(() => report("render", new Error("boom"))).not.toThrow();
  });
});

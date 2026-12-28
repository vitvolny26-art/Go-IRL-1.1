import { describe, expect, it } from "vitest";
import {
  buildBeautyFileShareBridgeTarget,
} from "./telegramBeautyFileShareBridge";

describe("Telegram Beauty file share bridge", () => {
  it("builds a cache-busted image bridge for a Beauty landing URL", () => {
    const target = new URL(buildBeautyFileShareBridgeTarget(
      "GO IRL: Studio Vita\n\nhttps://go-irl.fun/s/beauty-test?language=cs&date=2026-08-07",
      "Studio Vita",
      "fixed",
    ));
    const image = new URL(target.searchParams.get("image") || "");

    expect(target.origin).toBe("https://go-irl.fun");
    expect(target.pathname).toBe("/beauty-share-bridge.html");
    expect(target.searchParams.get("language")).toBe("cs");
    expect(image.origin).toBe("https://go-irl-1-1.vercel.app");
    expect(image.searchParams.get("slug")).toBe("beauty-test");
    expect(image.searchParams.get("format")).toBe("image");
    expect(image.searchParams.get("share")).toBe("fixed");
  });

  it("rejects non-Beauty share text", () => {
    expect(buildBeautyFileShareBridgeTarget("GO IRL: Running", "Running", "fixed")).toBe("");
  });
});

it("uses the current categorized master link and exact Telegram artwork in the fallback", () => {
  const target = new URL(buildBeautyFileShareBridgeTarget("https://go-irl.fun/master/hairdresser/ludmila/ru","Ludmyla","fixed","telegram"));
  expect(target.searchParams.get("channel")).toBe("telegram");
  expect(target.searchParams.get("text")).toBe("https://go-irl.fun/master/hairdresser/ludmila/ru");
  const image = new URL(target.searchParams.get("image") || "");
  expect(image.searchParams.get("slug")).toBe("ludmila");
  expect(image.searchParams.get("channel")).toBe("telegram");
  expect(image.searchParams.get("language")).toBe("ru");
});

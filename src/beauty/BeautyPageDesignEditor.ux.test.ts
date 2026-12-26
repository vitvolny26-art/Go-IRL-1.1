import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import source from "./BeautyPageDesignEditor.tsx?raw";

const css = readFileSync(new URL("./beauty-page-design-editor.css", import.meta.url), "utf8");

describe("GROOMING026 P3 shared page editor", () => {
  it("uses one renderer for live preview and the public-ready surface", () => {
    expect(source).toContain("<BeautyPageRenderer workspace={workspace} language={language} preview />");
    expect(source).toContain("export function BeautyPageRenderer");
    expect(source).toContain("design.blocks.filter");
  });

  it("offers keyboard buttons for order and visibility without arbitrary code", () => {
    expect(source).toContain("moveBeautyPageBlock");
    expect(source).toContain("aria-pressed={visible(block)}");
    expect(source).not.toContain("contentEditable");
    expect(source).not.toContain("dangerouslySetInnerHTML");
  });

  it("covers compact phone and tablet widths without horizontal overflow", () => {
    expect(css).toContain("width:min(100%,390px)");
    expect(css).toContain("min-width:0");
    expect(css).toContain("@media(min-width:768px)");
    expect(css).toContain("@media(max-width:390px)");
  });
});

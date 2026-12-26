import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const baseCss = readFileSync(new URL("./beauty-setup.css", import.meta.url), "utf8");
const mobileCss = readFileSync(new URL("./beauty-master-mobile-nav.css", import.meta.url), "utf8");
const desktopCss = readFileSync(new URL("./beauty-workspace-desktop.css", import.meta.url), "utf8");

function block(css: string, selector: string, start = 0): string {
  const index = css.indexOf(selector, start);
  expect(index).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", index);
  let depth = 1;
  let end = open + 1;
  for (; depth && end < css.length; end++) {
    if (css[end] === "{") depth++;
    if (css[end] === "}") depth--;
  }
  expect(depth).toBe(0);
  return css.slice(open + 1, end - 1);
}

describe("workspace navigation responsive cascade contract", () => {
  it("keeps shared fixed footer geometry strictly below desktop breakpoint", () => {
    const footerComment = baseCss.indexOf("Bottom navigation is mobile-only");
    expect(footerComment).toBeGreaterThan(0);
    const mobile = block(baseCss, "@media (max-width: 979px)", footerComment);
    const footer = block(mobile, ".beauty-workspace-shell .beauty-pilot-nav");
    expect(footer).toContain("position: fixed");
    expect(footer).toContain("bottom: 0");
    expect(footer).toContain("translateX(-50%)");
    expect(baseCss.match(/\.beauty-workspace-shell \.beauty-pilot-nav\s*\{[^}]*position:\s*fixed/g)?.length).toBe(1);
  });

  it("gates the complete five-tab mobile stylesheet at 979px", () => {
    const mobile = block(mobileCss, "@media (max-width: 979px)");
    expect(mobileCss.slice(mobileCss.indexOf("{") + 1, mobileCss.lastIndexOf("}"))).toBe(mobile);
    expect(block(mobile, ".beauty-workspace-shell .beauty-pilot-nav")).toContain("repeat(5, minmax(0, 1fr))");
  });

  it("uses a compact non-overlapping desktop sidebar in an explicit grid area", () => {
    const desktop = block(desktopCss, "@media (min-width: 980px)");
    const pilot = block(desktop, ".beauty-workspace-shell .beauty-pilot {");
    expect(pilot).toContain("grid-template-columns: 184px minmax(0, 1fr)");
    expect(pilot).toContain('grid-template-areas: "navigation content"');
    const nav = block(desktop, ".beauty-workspace-shell .beauty-pilot > .beauty-pilot-nav");
    expect(nav).toContain("position: sticky");
    expect(nav).toContain("grid-area: navigation");
    expect(nav).toContain("bottom: auto");
    expect(nav).toContain("left: auto");
    expect(nav).toContain("transform: none");
    expect(nav).toContain("width: 100%");
    expect(nav).toContain("grid-auto-rows: minmax(38px, auto)");
    const row = block(desktop, ".beauty-workspace-shell .beauty-pilot > .beauty-pilot-nav > button,");
    expect(row).toContain("min-height: 38px");
    expect(row).toContain("font-size: 12px");
    expect(block(desktop, ".beauty-workspace-shell .beauty-workspace-view")).toContain("grid-area: content");
  });

  it("keeps wider desktop compact and avoids fixed child widths on narrow desktop", () => {
    expect(block(desktopCss, "@media (min-width: 1280px)")).toContain("grid-template-columns: 184px minmax(0, 1fr)");
    const narrow = block(desktopCss, "@media (min-width: 980px) and (max-width: 1199px)");
    expect(narrow).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(narrow).toContain(".beauty-workspace-requests-grid");
  });
});

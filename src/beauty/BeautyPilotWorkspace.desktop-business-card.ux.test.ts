import { describe, expect, it } from "vitest";
import workspaceSource from "./BeautyPilotWorkspace.tsx?raw";
import editorSource from "./BeautyShareCardEditor.tsx?raw";
import { readFileSync } from "node:fs";

const desktopCss = readFileSync(new URL("./beauty-workspace-desktop.css", import.meta.url), "utf8");

describe("GROOMING002-F desktop business-card layout", () => {
  it("integrates the existing share-card editor as a desktop master-workspace surface", () => {
    expect(workspaceSource).toContain("beauty-workspace-business-card-view");
    expect(workspaceSource).toContain("beauty-workspace-business-card-editor");
    expect(desktopCss).toContain(".beauty-workspace-shell .beauty-workspace-business-card-editor .beauty-share-card-heading");
    expect(desktopCss).toContain("grid-template-areas: \"preview appearance services\"");
    expect(desktopCss).toContain("width: min(100%, clamp(200px, 48dvh, 360px))");
    expect(desktopCss).toContain("aspect-ratio: 6 / 5");
  });

  it("keeps all editing groups available without a sticky preview overlay", () => {
    expect(editorSource).toContain("beauty-share-card-preview-settings");
    expect(editorSource).toContain("beauty-share-card-appearance");
    expect(editorSource).toContain("beauty-share-card-services-controls");
    expect(editorSource.indexOf('beauty-share-card-status')).toBeGreaterThan(editorSource.indexOf('beauty-share-card-preview"'));
    expect(editorSource).toContain('role="status" aria-live="polite"');
    expect(editorSource).not.toContain('className="beauty-share-card-updating"');
    expect(desktopCss).toContain('grid-template-areas: "preview appearance services"');
    expect(desktopCss).toContain('width: min(100%, 300px, 42dvh)');
  });

  it("keeps the desktop integration presentation-only", () => {
    expect(desktopCss).toContain("display: none");
    expect(desktopCss).toContain("position: relative;\n    top: auto;");
    expect(workspaceSource).toContain("businessCardEditor");
    expect(workspaceSource).not.toContain("renderBeautyShareCard");
  });
});

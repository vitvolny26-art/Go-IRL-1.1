import { describe, expect, it } from "vitest";
import pageSource from "./BeautyMasterWorkspacePage.tsx?raw";
import shareCardSource from "./BeautyShareCardEditor.tsx?raw";
import editorSource from "./BeautyWorkspaceContentEditor.tsx?raw";

describe("profession-driven master workspace", () => {
  it("selects profession on the master page and applies it globally", () => {
    expect(pageSource).toContain("<AppHeader");
    expect(pageSource).toContain('<div className="beauty-header-controls">');
    expect(pageSource.indexOf('<div className="beauty-header-controls">')).toBeGreaterThan(pageSource.indexOf('<main className="beauty-shell beauty-workspace-shell"'));
    expect(pageSource).toContain("applyBeautyProfession(workspace, profession, language)");
    expect(pageSource).toContain("visibleProfessions.map");
    expect(pageSource).toContain("assignedProfession ? [assignedProfession] : beautyProfessionIds");
    expect(pageSource).toContain("if (getBeautyWorkspaceServerProfession(scope)) return;");
    expect(pageSource).toContain("definition.defaultIcon");
    expect(pageSource).toContain("onLanguageChange={setLanguage}");
    expect(pageSource).not.toContain("beauty-header-close");
    expect(pageSource).not.toContain("GO IRL · Services / Grooming /");
    expect(pageSource).not.toContain("<h1>{presentation.workspaceTitle[language]}</h1>");
  });

  it("does not expose profession as a per-service editor field", () => {
    expect(editorSource).not.toContain("beautyServiceSpecializations.map");
    expect(editorSource).not.toContain("updateService(index, { specialization:");
  });

  it("offers service variants from the selected profession registry", () => {
    expect(editorSource).toContain("professionServiceSuggestions(professionId, contentLanguage)");
    expect(editorSource).toContain("createBeautyProfessionService(language, professionId");
  });
});

describe("canonical share card visibility",()=>{
  it("never renders or offers download of a mismatched or failed bitmap",()=>{
    expect(shareCardSource).toContain('workspace.shareCard.sourceFingerprint === currentFingerprint');
    expect(shareCardSource).toContain('workspace.shareCard.status === "ready" || (workspace.shareCard.status === "updating" && getBeautyShareCardGeneratedBatch(currentFingerprint))');
    expect(shareCardSource).toContain('{hasCurrentGeneratedCard\n            ? <img');
    expect(shareCardSource).toContain('{hasCurrentGeneratedCard && (resolveBeautySpecializationPresentation(workspace)');
    expect(shareCardSource).toContain('sourceFingerprint: expectedFingerprint,\n              generatedImageDataUrl: ""');
  });
});

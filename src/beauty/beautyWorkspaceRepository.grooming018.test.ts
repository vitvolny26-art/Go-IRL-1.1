import { describe, expect, it } from "vitest";
import repositorySource from "./beautyWorkspaceRepository.ts?raw";

describe("GROOMING018 Beauty workspace repository bridge", () => {
  it("prefers page-design save v5 and falls back without dropping legacy compatibility", () => {
    expect(repositorySource).toContain('beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile_v5", expandedParams)');
    expect(repositorySource).toContain('beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile_v4", legacyExpandedParams)');
    expect(repositorySource).toContain('beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile_v3", legacyExpandedParams)');
    expect(repositorySource.indexOf('save_my_beauty_profile_v5')).toBeLessThan(repositorySource.indexOf('save_my_beauty_profile_v4'));
    expect(repositorySource).toContain('saveLocalizedBeautyWorkspace(workspace, scope)');
    expect(repositorySource).toContain('saveLegacyBeautyWorkspace(workspace, scope)');
  });

  it("maps the server city id instead of hardcoding Olomouc", () => {
    expect(repositorySource).toContain('city: getCity(row.city_id).name[language]');
    expect(repositorySource).not.toContain('city: "Olomouc"');
  });
});

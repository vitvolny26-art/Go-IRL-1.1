import { describe, expect, it } from "vitest";
import repositorySource from "./beautyShareCardRepository.ts?raw";
import editorSource from "./BeautyShareCardEditor.tsx?raw";
import migration from "../../supabase/migrations/20261228120000_grooming026_brand001_typography.sql?raw";

describe("BRAND001 typography persistence source contract", () => {
  it("saves fonts in the versioned RPC and does not silently fall back for custom typography", () => {
    expect(repositorySource).toContain('rpc("get_my_beauty_share_card_v2")');
    expect(repositorySource).toContain('rpc("save_my_beauty_share_card_v2"');
    expect(repositorySource).toContain("p_title_font: typography.titleFont");
    expect(repositorySource).toContain("p_description_font: typography.descriptionFont");
    expect(repositorySource).toContain("beauty_share_typography_rpc_missing");
    expect(repositorySource).toContain("titleFont: row.title_font, descriptionFont: row.description_font");
  });

  it("retains the owner and revision guards and restricts new RPC grants", () => {
    expect(migration).toContain("where profile.owner_user_key = v_user_key");
    expect(migration).toContain("public.go_irl_current_user_is_professional()");
    expect(migration).toContain("public.go_irl_owns_beauty_profile(card.profile_id)");
    expect(migration).toContain("on conflict on constraint beauty_share_cards_pkey");
    expect(migration).toContain("current_card.updated_at is not distinct from p_expected_updated_at");
    expect(migration).toContain("v_legacy_client and (v_existing_title_font");
    expect(migration).toContain("from public, anon");
    expect(migration).not.toContain("security definer");
  });

  it("uses the current account workspace editor and invalidates generation when fonts change", () => {
    expect(editorSource).toContain("value={typography.titleFont}");
    expect(editorSource).toContain("value={typography.descriptionFont}");
    expect(editorSource).toContain('titleFont: event.target.value }), status: "updating", sourceFingerprint: ""');
    expect(editorSource).toContain('descriptionFont: event.target.value }), status: "updating", sourceFingerprint: ""');
  });
});

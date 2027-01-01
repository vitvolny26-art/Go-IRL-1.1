import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  new URL("../supabase/migrations/20270101025500_cpbot_reference_authority_gate.sql", import.meta.url),
  "utf8",
);

describe("CPBot official-reference authority migration contract", () => {
  it("replaces only the existing fail-closed validation function", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION cpbot_live.validate_manifest(p_event uuid,p_raw text)");
    expect(sql).toContain("SECURITY DEFINER SET search_path=''");
    expect(sql.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
    expect(sql).not.toMatch(/\b(?:CREATE TABLE|ALTER TABLE|GRANT|CREATE ROLE)\b/i);
    expect(sql).toContain("FROM cpbot_live.route_config WHERE singleton AND enabled");
    expect(sql.trimEnd()).toMatch(/COMMIT;$/);
  });
  it("requires protected event authority, not caller-declared rights", () => {
    expect(sql).toContain("auth:=v.metadata->'cpbot_reference_authority_v1'");
    expect(sql).toContain("auth->>'approved_by'=cfg.owner_id::text");
    expect(sql).toContain("auth->>'rights_evidence'=m->>'rights_evidence'");
    expect(sql).toContain("selected <@ (auth->'rights_channels')");
    expect(sql).toContain("auth->>'event_revision'=m->>'event_revision'");
    expect(sql).toContain("auth->>'media_revision'=m->>'media_revision'");
    expect(sql).toContain("auth->>'receipt_sha256'=cpbot_live.hash_text(cpbot_live.canonical(rr))");
    expect(sql).toContain("ref->'independent_storage_readback'='true'::jsonb");
    expect(sql).toContain("ref->>'source_kind'='organizer_official'");
  });
  it("requires complete visual proof before approval", () => {
    for (const field of ["full_bleed", "no_padding", "no_added_goirl_logo", "visual_fidelity", "exact_text"]) {
      expect(sql).toContain("rv->'" + field + "'='true'::jsonb");
    }
    expect(sql).toContain("(x1+x2)/2 BETWEEN 0.4 AND 0.6");
    expect(sql).toContain("(y1+y2)/2 BETWEEN 0.4 AND 0.6");
    expect(sql).toContain("txt_bbox:=rv->'story_text_bbox'");
  });
  it("binds exact approved assets across placements and requires the canonical link", () => {
    expect(sql).toContain("records->'telegram'->>'asset_sha256'=records->'site'->>'asset_sha256'");
    expect(sql).toContain("records->'ig_feed'->>'asset_sha256'=records->'fb_feed'->>'asset_sha256'");
    expect(sql).toContain("records->'ig_story'->>'asset_sha256'=records->'fb_story'->>'asset_sha256'");
    expect(sql).toContain("sb->>'portrait_sha256'=ref->'variants'->'story'->>'sha256'");
    expect(sql).toContain("WHERE url_part=canonical_link");
  });
});

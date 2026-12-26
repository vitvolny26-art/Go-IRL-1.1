import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../../supabase/migrations/20260903120000_grooming018j_beauty_cabinet_lifecycle.sql", import.meta.url), "utf8");
const boundMigration = readFileSync(new URL("../../supabase/migrations/20261226190000_masters001_bound_platform_handoff.sql", import.meta.url), "utf8");
const adminApi = readFileSync(new URL("../../api/_shared/beauty-owner-transfers.ts", import.meta.url), "utf8");

// Safety baseline: the current platform handoff is a bearer-link auto-approval flow.
// Never expose a superadmin initiation action before the candidate is bound to a
// verified Google identity server-side. This regression guard protects against
// inadvertently shipping a public invitation that can transfer the wrong cabinet.
describe("MASTERS001 platform handoff release gate", () => {
  it("recognizes that platform handoff changes ownership during claim", () => {
    const claim = migration.slice(migration.indexOf("create or replace function public.go_irl_claim_beauty_workspace_owner_transfer"), migration.indexOf("create or replace function public.go_irl_decide_beauty_workspace_owner_transfer"));
    expect(claim).toContain("if v_transfer.transfer_kind = 'platform_handoff' then");
    expect(claim).toContain("owner_user_key = p_candidate_user_key");
  });
  it("does not expose an unbound platform-handoff initiation action", () => {
    expect(adminApi).toContain("go_irl_prepare_bound_beauty_platform_handoff");
    expect(boundMigration).toContain("expected_candidate_user_key is distinct from p_candidate_user_key");
    expect(boundMigration).toContain("i.provider_user_id = v_transfer.expected_google_provider_user_id");
    expect(boundMigration).toContain("candidate_mismatch");
  });
  it("keeps the privileged preparation RPC service-role only", () => {
    expect(migration).toContain("revoke all on function public.go_irl_prepare_beauty_platform_handoff(uuid,text,timestamptz,text) from public, anon, authenticated;");
    expect(migration).toContain("grant execute on function public.go_irl_prepare_beauty_platform_handoff(uuid,text,timestamptz,text) to service_role;");
  });
});

const googleVerifier = readFileSync(new URL("../../supabase/functions/verifyGoogleSession/index.ts", import.meta.url), "utf8");
const transferEdge = readFileSync(new URL("../../supabase/functions/claimBeautyWorkspaceOwnerTransfer/index.ts", import.meta.url), "utf8");
describe("MASTERS001 exact Google subject proof", () => {
  const proofRpc = boundMigration.slice(boundMigration.indexOf("create or replace function public.go_irl_claim_beauty_workspace_owner_transfer(\n  p_token_hash text,\n  p_candidate_user_key text,\n  p_google_subject_proof text"));
  it("signs the verified provider subject, never the email", () => {
    expect(googleVerifier).toContain("`google:${providerUserId}`");
    expect(googleVerifier).toContain("go_irl_google_subject_proof: subjectProof");
    expect(googleVerifier).not.toContain("go_irl_provider_user_id");
  });
  it("passes only a signed JWT claim into the proof-bearing SQL overload", () => {
    expect(transferEdge).toContain("p_google_subject_proof: claims.go_irl_google_subject_proof || null");
    expect(proofRpc).toContain("expected_google_subject_proof is distinct from p_google_subject_proof");
    expect(proofRpc).toContain("candidate_mismatch");
  });
  it("blocks legacy two-argument handoffs and missing or malformed proof", () => {
    const legacy = boundMigration.slice(boundMigration.indexOf("create or replace function public.go_irl_claim_beauty_workspace_owner_transfer("), boundMigration.indexOf("create or replace function public.go_irl_claim_beauty_workspace_owner_transfer(", boundMigration.indexOf("create or replace function public.go_irl_claim_beauty_workspace_owner_transfer(")+1));
    expect(legacy).toContain("if v_transfer.transfer_kind = 'platform_handoff' then");
    expect(legacy).toContain("'candidate_mismatch'::text");
    expect(proofRpc).toContain("p_google_subject_proof !~ '^[0-9a-f]{64}$'");
  });
});

it("generates the owner-transfer claim route recognized by the existing page", () => {
  const adminApiSource = readFileSync(new URL("../../api/_shared/beauty-owner-transfers.ts", import.meta.url), "utf8");
  const claimPage = readFileSync(new URL("../beauty/BeautyWorkspaceOwnerTransferClaimPage.tsx", import.meta.url), "utf8");
  expect(adminApiSource).toContain("/beauty/claim?owner_transfer=${encodeURIComponent(token)}");
  expect(claimPage).toContain('searchParams.get("owner_transfer")');
});

it("does not falsely promise Superadmin approval for a pre-authorized platform handoff", () => {
  const page = readFileSync(new URL("../beauty/BeautyWorkspaceOwnerTransferClaimPage.tsx", import.meta.url), "utf8");
  expect(page).not.toContain("Waiting for superadmin approval");
  expect(page).not.toContain("Ожидаем решения суперадминистратора");
  expect(page).not.toContain("Čekáme na rozhodnutí superadmina");
  expect(page).toContain("A superadmin-invited handoff completes after account verification");
  expect(page).toContain("other transfers may require approval");
});

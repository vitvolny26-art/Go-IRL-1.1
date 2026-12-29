# DEL000 — Edge terminal-queue recovery (2026-12-29)

Role: Automation Engineer. Base: fce2ae2 (fce2ae24d318f2ddbe16f427c4cb95e18b4d7b59).
Commit not yet created at evidence capture. Owner authorized TEST SQL/Edge, commit, push, Ready PR and exact-head CI; merge and production activation excluded.

## Root cause
Production Edge telegramEventSupergroup v128 excludes legacy terminal_telegram_delete errors, but does not set fallback_pending/mtproto_required. Read-only production ledger reconciliation: 37 expired open entries, all stranded in pending; current Edge eligible=0 and MTProto eligible=0; three still-active entries. Independent Telegram inspection confirmed 25 exact live expired messages, 12 open rows need presence verification; Noc vědy and two Activity posts require separate identity/lifecycle diagnosis. HTTP 200 and checked=0 did not establish successful expiry.

## Bounded changes
- Exact due terminal/old records are CAS transitioned directly to fallback_pending, mtproto_required=true, with retry due immediately. No repeated Bot API refusal or physical deletion in this branch.
- Scope selection by expiry, retry and pending; dry-run avoids writes and Telegram; stale claims recovered only if expired. Full snapshot CAS and preflight preserve updated/replaced/active records, acknowledgement must be true, mismatched terminal write never counts as deleted.
- Existing MTProto consumer stays unchanged: it verifies present before delete, exact CAS snapshot, acknowledgement and absent after. Initially absent remains ambiguous; no blind reconciliation. External Telegram action and data mutation are not a distributed atomic transaction.
- Existing 24-file production Edge package differs from main on 5 files (index.ts, legacy.ts, cityPostersPublication.ts, telegram-event-card.ts, telegram-city-publication-core.ts). Do not blindly deploy entire package without bundle parity review. Separate production approval and controlled activation are required.
- Three source/test files, no production SQL/workflow modifications.

## Verification
- Before patch, 5 new dynamic test cases failed; after patch 11 real-function mock tests passed. 61/61 targeted, 3142 Vitest passed/4 skipped and all ancillary suites; repository hygiene, lint (five pre-existing warnings), typecheck, build, full pnpm test PASS, git diff --check PASS.
- Modified expiry function isolated Deno typecheck PASS with same pinned npm dependency remap (2.108.2). Full bundle Deno check blocked by esm.sh network; remapped/sloppy-imports base and patch have the same two existing communicationVerification.ts errors, no introduced function errors. Do not claim full bundle typecheck PASS.
- TEST (not PROD) initially lacked ledger and Edge. Actual TEST PostgreSQL temp-table CAS: 37 selected, simulate one concurrent refresh, 36 transferred, protected touched=0. Temporary objects removed. Owner further authorized a TEST-only ledger schema (existing canonical ledger migration subset, no Meta schema changes), RLS enabled, anon/authenticated SELECT denied; 43 isolated draft event/ledger fixtures, no real personal data or Telegram.
- Hosted TEST Edge del000-expiry-qa v1 uses exact source expiry fragment SHA256 c7c84aa5290c77342392977341de9176ed3d29e7f58db7e0ae019e47c0be539f; actual Supabase SDK, scoped TEST ledger and stub Telegram, strict JWT and nonce/project guard. Dry-run HTTP 200 checked 37, fallback 0, botCalls 0, exact checksum unchanged. Batch 1 HTTP 200 checked/fallback 25/25; batch 2 12/12; batch 3 0/0, no Bot API calls. Independent SQL exact 37 fallback due, delete attempts 0, pending 0, all 6 protected records and timestamps unchanged, unexpected deletions 0. Wrong nonce 403. After testing all 43 synthetic fixtures removed; readback remaining events/ledger 0. TEST Edge v2 replaced with disabled 410 handler, verified; nonce removed. Empty secured TEST ledger retained for future isolated regression. No actual Telegram deletion, no production change.

## Release gate
Base fce2ae2; Ready PR and CI requested by owner separately. No claim of production success; current 37 legacy rows require controlled production Edge release, then exact runtime readback. Before allowing real deletion, verify remaining 12 target presence and ensure no concurrent old/alternate scheduler; do not confirm deletion based on empty selection or HTTP alone.

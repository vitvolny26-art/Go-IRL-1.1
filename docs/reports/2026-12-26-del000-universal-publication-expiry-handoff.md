# DEL000 — Universal Publication Expiry

Status: Ready for commit approval. Commit not created.

Baseline: `ab78783c286e90dfe51ae290171f967c1a2235d2` (`main`, verified 2026-12-26).
Worktree: isolated `del000-worktree` from the exact baseline.

## Implemented

- Added repository-only migration `20261226070000_del000_universal_publication_expiry.sql` with retry state, next-run rotation, MTProto fallback marker and publication fingerprint fields.
- Telegram expiry now uses an optimistic claim, bounded attempts, chronological queue rotation and `fallback_pending` instead of closing the ledger on ambiguous/terminal Bot API absence.
- Bot API messages older than 48 hours or exhausted retries are routed to the existing MTProto fallback contract through `mtproto_required=true`.
- Preserved publication expiry and Telegram message identity on the existing publication upsert/update path.
- Preserved independent INT009 Meta feed expiry and social relay paths; added compatible queue fields/indexes without coupling Facebook and Instagram failures.
- Added hourly Vercel schedule `2 * * * *`; existing 15-minute Reminder Worker / INT009 Pending / Social Relay execution path remains unchanged.
- Added focused DEL000 contract tests for ambiguity, retry/fallback and public expiry visibility.

## Verification

- `pnpm run repo:check`: PASS.
- `pnpm run lint`: PASS with 3 pre-existing warnings, 0 errors.
- `pnpm run typecheck`: PASS.
- `CI=true pnpm test`: PASS — 508 test files, 2624 tests (2620 passed, 4 skipped).
- `pnpm run build`: PASS; cinema verification 49 tests passed.
- Targeted DEL000/AFISHI008/INT009 tests: PASS — 3 files, 20 tests.
- `git diff --check`: PASS.
- `vercel.json` JSON parse: PASS.

PostgreSQL 17 execution was not available because `psql` is not installed in the isolated environment. No SQL was applied to any database. No Telegram, Facebook, Instagram or other real publication was deleted.

## Changed files

- `supabase/functions/telegramEventSupergroup/cityPostersPublication.ts`
- `supabase/migrations/20261226070000_del000_universal_publication_expiry.sql`
- `api/_shared/publication-expiry.ts`
- `src/publicationExpiry.test.ts`
- `vercel.json`

No commit, push, PR, merge, deploy, secret change, production migration or TEST mutation was performed.

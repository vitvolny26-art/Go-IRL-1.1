---
title: "INT012.01.06: ChatGPT Sites release adapter, DEV verification"
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---

# INT012.01.06: Sites release verification

## Task

Build a DEV-only verification adapter on `dev/int012-01-release-management`
baseline `d8b9902`, without publishing or modifying production.

## Files inspected

- `docs/architecture/INT012_01_UNIFIED_RELEASE_MANAGEMENT.md`
- `scripts/release-dev/release-manifest.cjs` and `release-gate.cjs`
- `.github/workflows/int012-01-regression.yml`

## Findings

The Sites connector reports v51, Sites source commit `60d4705`, with a
successful publish record. This is not independent proof of what the
public URL currently serves. No live manifest readback was established.

## Changes made

- Added `verifySitesDev`: requires matched saved version and publish
  receipt with fresh observation, then checks the exact loopback origin
  through the existing bounded manifest probe. Sites source SHA stays
  separate; `git_sha` is null for `chatgpt-site`.
- Added 26 built-in Node tests and included them in the existing isolated
  DEV CI release-regression command. Updated architecture with the DEV
  evidence contract.
- Runtime verdicts: `MATCH`, `DRIFT`, `UNKNOWN`, `STALE`. No
  publication, promotion, registry write or authentication capability.

## Checks

- Sites adapter: 26/26, all release-dev Node tests: 109/109.
- Repository check, lint, typecheck, and build: PASS.
- Default `pnpm run test` did not pass: Vitest discovers existing release-dev
  Node-only suites and reports “No test suite found”. Reproduced on an
  unchanged baseline file. The new suite was renamed to
  `sites-adapter.node-test.cjs` so Vitest does not discover it.
- Vitest excluding existing Node-only files: 2,381 passed, 3 skipped;
  existing additional test stages also passed separately.
- Remote GitHub CI not run; no commit or push.

## Risks

Fixture results do not prove live Sites readback or visitor behavior, and
the comparator checks declared manifest identity, not all served assets.
An independently sourced receipt and immutable version endpoint are needed
for a future release. Do not treat an unavailable public probe as a match.

## Not touched

No changes to Sites, Vercel, VPS, main, Supabase, deployed workflows,
production configuration, or data. No Preview was created.

## Next step

Review the patch and authorize commit/push to the DEV branch separately
if remote CI is wanted. A live readback and publication require a separate
decision; the current Sites runtime remains UNKNOWN.

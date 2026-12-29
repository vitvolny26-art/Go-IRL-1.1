---
title: Agent Report — DEL000 transport diagnostics and fallback queue
owner: Automation Engineer
status: Partial
source_of_truth: false
last_review: 2026-12-29
next_review: 2026-12-30
---
# Agent Report — DEL000
## Task
Owner confirmed Automation Engineer, bounded local implementation only. Prepare transport diagnostics and MTProto fallback queue/CAS regression repair. No commit, PR, merge, deployment, production SQL, workflow mutation, credentials or real external actions.

## Role / sources inspected
Active AI Instructions Index and Common Operating Standard v1.2, Automation Engineer v1.1, GitHub Operating Standard v1.2, Bootstrap/Handoff v1.3, Evidence Contract, Reporting Standard, Retrieval Contract, Production Gate. Google Docs quota 429 on supplementary roadmaps was resolved by Drive text fetch; Master Roadmap, Automation & Orchestration Index, AFISHI roadmap and recent cleanup report inspected. GitHub main refreshed by a clean shallow local clone at 3b8bdcdf1d1684a2a9678ad68a43e89eee7bdfdc, exact main. Read repo AGENTS, DOCS_INDEX, README, setup, charter, report contract, DEL000 handoff, SQL migration contract and implementation usages. ClickUp search DEL000 returned zero exact tasks; no task creation or update.

## Findings
* Three prior n8n hourly executions 75359, 75528, 75686 = error. Latest natural scheduled run 75876 at 19:02 CET returned HTTP 200, Telegram ok=true, publish checked/published/reused 3/3/3, expiry checked/deleted/failed 0/0/0; Meta removed/expired/review 0. No new live run was triggered. This is consistent with recovery after shared worker ESM repair PR #1807 (production 3b8bdcd); not proof of exact per-request historical error cause or an empty fallback queue.
* API wrapper unhandled fetch rejection or body stream exception could return opaque HTTP 500. A fixed non-sensitive error/stage is returned as 502 only for actual transport errors; HTTP errors are preserved, no retries/extra side effects.
* MTProto fallback looked solely for terminal legacy error prefix; current Edge writes fallback_pending, mtproto_required, next_delete_at even for non-terminal exhausted retries. Query now selects actual due state, expiry, retry cutoff, correct flag, fixed bounded order, <=25.
* CAS verifies current open row, event/city/chat/message, expiry/retry timestamp, updated_at, attempts, fingerprint and last_error, including null fields. Before Telegram deletion, exact snapshot is re-read; if stale or initially absent, no deletion. After physical observed present + delete + absent readback, PATCH terminal state only on exact snapshot, validate independent exact response row; never close on CAS miss. No weakening of Telegram group identity guard, no SQL/migration changes.

## Changes made
api/_shared/city-posters-maintenance.ts
scripts/city-posters-mtproto-consumer.ts
scripts/city-posters-mtproto-consumer-core.ts
scripts/city-posters-mtproto-consumer.test.ts
src/del000MaintenanceTransport.test.ts
Patch DEL000-transport-fallback-3b8bdcd.patch SHA256 a85a0851a4e03c2f469fd7ef6c17e444ff84061cf8c6c0305d88aae769392728. git apply --check --reverse PASS in exact isolated worktree (new test included). No new endpoint, new workflow, or architecture change.

## Checks
- pnpm run lint PASS: five existing warnings, zero errors.
- pnpm run typecheck PASS.
- pnpm run build PASS: cinema verification 49/49, Vite production build.
- pnpm run test PASS: 570 passed/2 skipped test files, 3131 passed/4 skipped Vitest tests; further 5 Vitest and 86 Node tests PASS, staff/orchestration checks PASS.
- Targeted DEL000/AFISHI regressions 22/22 PASS.
- Deno entrypoint mock E2E 5/5 PASS; actual script executed with isolated synthetic env, local mock MTProto modules and mocked fetch, no network permission. Success, pre-delete stale CAS, post-delete CAS miss, initially absent, future retry. On failure confirmed no ledger closure; stale/future/absent did not call delete.
- Deno actual dependency check BLOCKED: JSR API package manifest '@mtcute/core' failed to load from https://jsr.io/@mtcute/core/meta.json; '@mtcute/deno' also attempted. Local Deno 2.9.10; CI uses 2.9.7. Mock execution is not verification of actual JSR library types.
- No external Telegram/Supabase/Meta test actions. Local preliminary checks only.

## Evidence ledger
Claim | Evidence | Scope
--- | --- | ---
Current main verified | GH:api/_shared/city-posters-maintenance.ts@3b8bdcdf1d1684a2a9678ad68a43e89eee7bdfdc | exact isolated baseline
Latest natural scheduled HTTP 200 | RUNTIME:bANwJkvbAVPvzSAm execution 75876 | 29 Dec 19:02 CET, no new execution
Role and release gates retrieved | DRIVE:1FEXVInEhmtY8HGal0gmo3fA9mdVGtQaYqUnqJRTwaCU and DRIVE:12xh2h5r0oVkfPgfnIsjVvd6nj4NEhP1jwm3nAtzgLHM | current task, no release permissions
Tests verified | local test logs and exact patch SHA256 above | local synthetic, not production proof

## GitHub / deployment target
Repository vitvolny26-art/Go-IRL-1.1; base main 3b8bdcd. Commit: not created. Branch/PR: not created. Deployment target: none. No workflow or production data changed. Current DEL000 job active version 19cbc620-0b18-4a21-a6dd-48a331d6dcb6 unchanged.

## Risks / blockers
Actual Deno JSR import manifest inaccessible; only separate synthetic module mock run passed. No production ledger count claimed. Exact-head CI with real Deno dependency resolution remains necessary before any merge. No release authorized. The local first pnpm attempt with CI=true tried an unrelated dependency reinstall and failed on unwritable pnpm home; exact-lock matched local dependency copy and ordinary pnpm scripts then completed GREEN.

## Next step
Keep local patch ready. Resolve real JSR check on existing authorized CI runner only after explicit commit/push/PR authorization. Do not merge or deploy until separately approved and exact-head CI green. No production re-run required for local QA.

## Current exact-base revalidation
19:23 CET main 84fa1f4: original patch SHA256 unchanged; lint/typecheck/build/test PASS; Vitest 3131 PASS/4 skipped, targeted 22/22, mock Deno entrypoint 5/5. Real JSR import remains blocked. Commit not created; no release.

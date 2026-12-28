---
title: SOCIAL018 — safe coexistence with legacy categories
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---
# Scope
Base main 7c60bf6. Queue read-only audit and local preparation only. No commit, push, PR, production SQL/env, live workflow edits/activation or posts authorized in this step.

## Read-only queue evidence
n8n audited actual shared DataTable social000_review_ledger Y610WcRHsuOKtKYE, execution 72112: 10 rows (5 published_verified, 3 superseded, 1 expired awaiting_decision, 1 legacy preview only); no currently open approval, no pending cleanup (3 done, 2 old terminal without cleanup state); 0 compact, 0 duplicate review keys, 0 parse failures. Legacy categories recorded: 2 activity, 4 event, 3 offer, 1 historical unknown. Do not delete the expired row or historical preview merely to switch. PROD control disabled and empty, releases 0, Meta Relay 24 rows: 6 live published feed, 18 removed or expired-verified, 0 queued/claimed/uploaded/needs_review/removing. Existing published/expiry processing retained. Fresh readback required immediately before cutover.

Current n8n exact versions: SOCIAL000 ZPqiy2KJh1xRlkd7 active 149, 92ced050-636f-4f73-b535-588c9ec98b6b; SOCIAL018 QB8oxmHXPFrBcGLi inactive 35, c328a9b9-4964-4d99-a994-315d2f3b089f; GoIT Marketing parent nPRD3Nqun76z1uMN active 16, bde02b50-18fd-412e-b0c9-44991be571d6. Legacy renderer is still archived/unavailable, so preserving the discovery and publication paths does not claim automatic poster generation works. It remains separate work.

## Risk and draft fix
Legacy existing DataTable guards do not recognize c18 statuses and reads are non-atomic. Compact claim only guarded its own slot. Two simultaneous producers could each send preview messages before ledger insertion. Do not switch by merely enabling the feature flag or deactivate all legacy categories.

New migration social018_shared_review_gate: two lanes share existing control row FOR UPDATE, legacy singleton and exact replay history. Compact claim wrapper checks legacy slot under same transaction; original compact RPC service-role access revoked to prevent bypass. Legacy admission excludes pre-made master revisions, keeps activity/event/offer/afisha/movie. Neither lane automatically clears on timeout/unknown Telegram receipt. Legacy release requires exact 4/4 verified receipts plus authenticated workflow cleanup proof; compact retains 2 feed + 2 cancelled Story path.

One existing /api/reminders/run mode provides authenticated legacy claim/release and HEAD; compact HEAD now verifies shared schema and adds capability v1. No extra Vercel functions. Default PROD control remains disabled. SQL operations only local PGlite; no PROD or TEST migration applied.

Parent patch preserves s0 legacy callbacks/messages (not disconnecting them), adds guarded s18 callback path to compact with exact capability, keeps single Telegram trigger and ordinary GoIT branch. Legacy patch modifies 3 existing nodes, inserts 9 bounded compatibility nodes (149→158 only old workflow); new compact remains 35. Exact original rendering/publishing/cleanup paths remain; legacy claim occurs after exact prepared package validation but before Telegram send. Compact master feed-only, no Stories. Legacy categories retain original four-placement behavior. Legacy gate mark follows exact cleanup CAS, retry scan processes oldest ready receipt, replays idempotent. Unconfirmed edit/send or partial cleanup quarantines slot; no blind resend, no blind reset. Future category adapters can move to compact separately, then retire legacy workflow.

## Tests
25 local SQL assertions PASS with shared PGlite row-lock paths, 26 targeted Vitest pass and API TypeScript, 27 Node tests including exact version guard, routing, binary and release scope. Actual graph shape readback: 149→158 legacy, 16→21 parent, one trigger, legacy callback and other original edges retained. n8n SDK node configs 14/14 valid, isolated scenarios 72171 normal, 72172 busy/no package, 72173 wrong receipt/no package, 72174 partial cleanup/no release, 72175 release failure/no final receipt. All external calls mocked; no content exposed or published. QA workflows archived.

## Cutover order (separate authorization)
1. Verify current main, full CI, exact workflow versions, fresh status counts, no pending old provider dispatch/approval/cleanup. Do not delete expired review or existing published posts.
2. Commit/push draft PR with TEST SQL rollback validation (TEST currently lacks relay fixture), merge and deploy only after explicit approval. Install migration disabled; verify old workflow unchanged, both slots empty, privilege/readback and HEAD gates.
3. At actual cutover, pause legacy new intake briefly and drain any in-progress executions. Install exact guarded legacy and parent graph patches using existing worker credential; no second webhook. Configure feature flag and enable shared control only after both patches ready, verify HEAD v1/v2. Activate compact 35-node workflow, restore legacy intake for other categories; never allow parallel producers without shared gate. Verify s0 legacy, s18 compact, no cross dispatch; synthetic dry-run only unless posts separately authorized. Preserve old pending/expiry ledgers. Recheck live slot and status before any real publish.
4. Rollback: stop new review intake, reconcile any reserved slot and drain current external work, disable feature flag and shared control; deactivate compact; restore exact original parent and SOCIAL000 versions before restarting legacy. No direct old compact RPC bypass; rollback of SQL not needed for disabling. Do not reset slot without exact operator reconciliation.

No real change in active workflows, Supabase production, GitHub main or public posts. The next approval is for PR and TEST SQL only.

Final full local repo:check, lint (0 errors, 4 existing warnings), TypeScript, build, Vitest 2,934 PASS / 4 skipped, all auxiliary suites, 27 SOCIAL018 Node checks, bundle budget and diff check PASS. This is not remote CI; draft not committed.

## TEST SQL verification (approved follow-up)
GO IRL 1.1 TEST project fgajrdwtpvmhgnxhwjqs: prerequisite Meta relay and both gates absent. In a single transaction, created synthetic relay fixture, executed both exact migrations, asserted disabled controls, cross-lane exclusivity in both orders, same/foreign/stale replay guards, legacy 3/4 rejection and 4/4 release, compact 2 feeds + 2 cancelled Stories, no bypass of shared RPC, ACL and no direct legacy slot write. Actual TEST PostgreSQL returned SOCIAL018 SHARED GATE TEST transactional assertions PASS. Rollback readback: all 5 tables and 5 functions absent (10/10). No persistent TEST or PROD changes. Reproducible psql script scripts/qa/social018-shared-gate-test-rollback.sql (TEST only).
User approved commit, push, PR and TEST SQL; no merge, PROD SQL, deploy or activation. Exact-head GitHub CI required; Draft review-only PR, no real posts.

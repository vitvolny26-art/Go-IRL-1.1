---
title: SOCIAL018 — Compact Publisher / real parent and TEST SQL
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---
# SOCIAL018 — review-only PR

## Scope and authorization
Repository vitvolny26-art/Go-IRL-1.1, base 374f3ec. User approved commit, push, PR and TEST SQL, not merge, production SQL, Vercel, VPS, n8n activation, live publication or routing mutation. Merge target main (PR only), deploy target none. Keep existing SOCIAL000 149-node published workflow and 35-node SOCIAL018 inactive draft unchanged.

## Real ingress evidence
Current GoIT Marketing parent nPRD3Nqun76z1uMN, active version bde02b50-18fd-412e-b0c9-44991be571d6 (16 nodes). Historical actual child execution 67654 is integrated, parent 67653, Telegram Trigger with callback_query; corroborated 67610→67609, 67739→67738, 67816→67815. Execution 67636→67635 was owner message reply. Active parent graph contains Telegram Trigger, old owner/short s0 callback and editorial reply IF, Execute Workflow node for SOCIAL000 ZPqiy2KJh1xRlkd7, ordinary GoIT branch. No second webhook. Browser readback confirms SOCIAL000 published and SOCIAL018 draft.

A pure version-guarded patch `n8n/code/social018-parent-router-patch.cjs` prepares 16→21 nodes: exact s18 callback isolation; strict owner/chat/bot validation; authenticated HEAD capability v2; restore original Telegram payload; execute compact. During compact-only pilot legacy s0 callback/review replies stop, the ordinary GoIT Marketing path and existing graph remain unchanged. The patch is not applied. Credential reference must be the verified existing worker credential, never a secret. The source of ready-made JPEG is still the separate exact prepared request entry. Before actual cutover, drain legacy review/relay queues, pause legacy new review intake, verify actual enabled flags and exact candidate, then activate only with separate approval. Rollback drains compact, disables it, restores exact previous parent version and legacy intake; no stale compact fall-through. Other categories are retained in SOCIAL000, not redirected into master-only compact pilot.

## TEST SQL
Project GO IRL 1.1 TEST fgajrdwtpvmhgnxhwjqs (PostgreSQL 17). Original TEST lacks public.int009_meta_social_relay, so no persistent migration was applied. In one transaction created only synthetic reduced relay fixture, executed exact new migration, verified disabled gate, singleton, parent replacement and replay, 1/2 and active Story rejection, 2/2 release, later slot isolation and ACL checks. Actual PostgreSQL returned SOCIAL018 TEST transactional assertions PASS, then rollback; a fresh query verified fixture, control, releases, claim and release functions all absent (5/5). No real user/campaign records. Reproduction: scripts/qa/social018-test-rollback.sql with psql connected to TEST only; requires missing fixture objects. Prior isolated PGlite 19 assertions, local Vitest 53 targeted, 15 Node tests, n8n synthetic recovery evidence in recovery report. Parent 4 new Node tests PASS and actual graph shape readback confirms 21 nodes, one Telegram Trigger, original ordinary connections preserved. All 19 Node tests wired into pnpm test. No production changes.

## Quality checks
Full local repository checks PASS: repo:check, lint (0 errors, 4 pre-existing warnings), typecheck, build, pnpm test (Vitest 2,921 pass / 4 skip across 541 passing suites; extra Node SOCIAL018 19/19 and existing auxiliary suites PASS), bundle budget 44 chunks, diff check. Standalone Node test filenames changed to .node-test.cjs to avoid Vitest miscollecting them. Exact-head remote CI required after PR; no merge or deploy authorized. Commit code and PR link will be recorded in PR body and mirrored Drive evidence.

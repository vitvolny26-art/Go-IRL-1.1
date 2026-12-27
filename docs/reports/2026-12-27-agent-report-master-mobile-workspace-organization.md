---
title: Master workspace organization and mobile layout
owner: AI Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-27
next_review: 2026-12-28
---

## Task
Inspect the live SFN master workspace in Brave mobile emulation and reorganize the shared master cabinet, preserving booking, private data and calendar behavior.

## Files inspected
BeautyMasterWorkspacePage, BeautyPilotWorkspace, existing desktop/mobile workspace styles, private client and inbound panels, Google Calendar handoff and existing UI tests. Base main: e818b2b.

## Findings
Live 400px: private client forms, local records, inbound technical controls and OAuth dominated the page before the normal workspace. Every tab displayed the same private panels. The page editor also widened a mobile layout viewport to 418px on a 360px phone, displacing the fixed navigation.

## Changes made
- Overview first, with compact two-column status summary and collapsed local client panel.
- Incoming private cards belong to Requests; local records and Google Calendar belong to Appointments. Keep private panels mounted when hidden so session, unsaved input, and auto-sync are not reset on tab changes.
- Calendar handoff opens Appointments with calendar connection first. Existing profile and scope validation unchanged.
- Five existing navigation buttons, compact profession/settings/sign-out controls, styled file inputs and private controls, no duplicate empty request detail. Constrain mobile grids and keep footer above editor content, below booking dialogs.
- Shared action design: identical 44px controls, 12px radius, dark secondary and gold primary actions, semantic red destructive actions, accessible focus, consistent input and upload styling across all five tabs and settings; original public profile styling untouched. Preserve desktop navigation, existing publication and booking state transitions. No new API, SQL, OAuth scope, external transmission, or storage changes.

## Checks
- 20 focused test files, 62/62 PASS; targeted ESLint PASS; git diff --check PASS.
- Actual production Brave visual inspection at 400px.
- Synthetic isolated Chromium actual workspace route: all five tabs clickable, correct panel visibility, collapsed clients reopen with state retained, no page errors, no viewport expansion at 360, 390, 430, and 1440px. No production writes.
- Fresh main e818b2b was already broken in BeautyProfessionalProfilePortal.tsx:417 (literal backslash-n / invalid Unicode escape), unrelated to this patch. Full typecheck and runtime build on that base are blocked. Browser QA and TypeScript project build (tsc -b PASS) ran in a separate temporary fixture copy with only that pre-existing syntax defect repaired; the defect repair is NOT part of this patch.
- Explicit release approval received 14:23 Prague: commit, push, PR, merge after CI, VPS and Vercel. No commit, push, PR, merge or deployment performed yet. Current main CI run 52112408678 FAILURE; VPS run 52112408723 FAILURE; production Vercel dpl_F5SeSLXtCVofJcZkvksbPgzezPp8 ERROR. Separate PR #1750 remains open and cannot be merged at last readback. Production remains unchanged.

## Risks
Exact-main rebase and full release gates required after the separate profile fix lands. Actual Calendar event synchronization remains a separate real booking test.

## Not touched
Production data, personal records, confirmation mode, OAuth permissions, credentials, server contracts, public master profiles, Supabase, Edge functions, database migrations, payment or external CRM.

## Next step
Wait for fresh green main, verify precise diff, then one approved commit/PR and merge only after exact CI, VPS and Vercel deployment verification.

## Fresh-base release checkpoint (14:56 Prague)
PR #1750 was unblocked with merge-commit b7b026d; its verified tree remained identical to 9557c32. PR CI 52118291685 and exact verifier 52118347448 GREEN. PR #1750 merged to 7246b51; exact main CI 52118563024 GREEN. The approved patch applied cleanly without overlaps to 7246b51.
Fresh-base local repo check, full lint (zero errors, four existing warnings), typecheck, build, full test suite (2,834 passed / 4 skipped plus adjunct suites), bundle budget and diff check PASS. The local pnpm invocation was pinned to the repository's 9.15.4 version. No production writes and no new SQL.

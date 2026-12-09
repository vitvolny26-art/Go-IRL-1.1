---
title: Kino000(SR) exact owner approval
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-09
next_review: 2026-12-16
---

# Agent Report

## Task

Prepare atomic private Telegram approval for the current Kino000(SR) cinema cohort: Top 7 together, then ranks 8, 9 and 10 individually. Merge target: GitHub `main`. Deployment target for this task: none.

## Files inspected

Repository governance and CI, the current cinema Worker and journal contract, the active and draft Wednesday n8n graphs, and the existing catalog and journal schema.

## Findings

The old report was configured for a static week, and a row-by-row API update could accept part of a group. A personal Telegram button also needs to be tied to the one message and exact catalog revisions presented to its recipient.

## Changes made

- Propose a service-role-only intent and three SQL RPCs for issue, private-message binding, and atomic claim. No existing row is approved or published by installing the migration.
- Preserve the Thursday Prague-time guard. Reject stale catalog revisions and duplicate callbacks. Earlier ranks need matching catalog and Telegram receipts in the existing Worker journal before offering or accepting ranks 8–10.
- Add a side-effect-free n8n adapter and automated adapter tests to the repository test command. Keep database-rehearsal dependencies out of the production package.

## Checks

- Clean-checkout gates passed: repository check, lint (three existing warnings), typecheck, build, full test suite and diff check. An unrelated Telegram image test timed out once; the unchanged test passed in isolation and in the full rerun (2,354 Vitest assertions passed, three skipped).
- The isolated n8n QA run [#66431](https://n8n.go-irl.fun/workflow/a44JAjWOAUyMIdIE/executions/66431) passed 20 assertions. It had no credentialed nodes, writes, sends, or publishing.
- The isolated Postgres rehearsal at preparation passed 19 scenarios, including rollback of all seven approvals when one card changes, duplicate callback rejection, and sequential receipt gates.
- The exact SQL migration and adapter deployment are intentionally separate from this source PR.

## Risks

A lost send or RPC response requires reconciliation from the intent and Worker journal. Never automatically reissue a private button or dispatch again on an ambiguous response. The test fixture cannot substitute for checking the full Telegram → n8n → Supabase → Worker path against the staging schema.

## Not touched

Production schema and records, active n8n workflow, Telegram messages, Worker runtime, deployments, secrets, and existing catalog permissions.

## Next step

Verify this PR's exact-head CI. The migration and the actual n8n callback wiring require separate release approvals and end-to-end verification. Use the existing Telegram trigger and confirm independent receipts before opening the next scope.

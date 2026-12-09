---
title: Kino000(SR) exact Worker journal
owner: GO IRL Automation Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-09
next_review: 2026-12-10
---

# Kino000(SR) exact Worker journal

## Task
Keep the exact-card publication command single-item and fail closed on replay or ambiguous provider failure. Extend journal support to the individually approved cards at ranks 8–10.

## Files inspected
Exact Worker, daily catalog materializer, Telegram publication edge, original attempt journal and schema, installer contract, and private n8n Worker identity check #66422.

## Findings
Production runtime d94c069 confirms exact Worker and helper hashes but does not persist an attempt before dispatch. The existing journal rejects rank 8 or above. A read-only production check found zero duplicate catalog IDs in that journal, and the current Worker role has SELECT, INSERT and UPDATE there.

## Changes made
- Draft migration admits ranks 1–10 and requires a unique attempt per catalog UUID, across source runs. The exact Worker uses that uniqueness as a required database contract and does not send when it cannot confirm a claim.
- Journal completion requires independent readback of the catalog, public event and Telegram receipt. An ambiguous error is recorded as unknown and never automatically retried or compensated.
- Existing Worker CLI still accepts exactly one UUID; the patch does not install the Telegram prompt router.
- The apparent legacy-installation contract requiring automatic rollback was replaced with the new journal-before-side-effects and independent receipt requirements.

## Checks
- Repository base: dcf43f48c5b66f9b98a421fcc8b90cbbcb4c23aa. Commit: not created.
- pnpm repo:check, lint, typecheck, build and test: PASS locally. Lint had three existing warnings, zero errors.
- Isolated PostgreSQL rehearsal: prior journal row preserved, rank 10 accepted, duplicate across source runs skipped, rank 11 rejected, and an unknown attempt cannot be reopened.
- GitHub Actions on the candidate, production mutation/deploy, and live Telegram calls: NOT RUN.

## Risks
A crash after a side effect and before a verified terminal receipt requires operator reconciliation; replay remains blocked rather than risking duplicate posts. Do not set the n8n Worker evidence flag true until the exact migrated server version and receipts are independently verified. The controller still needs the exact current-cycle approval route.

## Not touched
GitHub main, deployment, production Supabase schema or data, n8n production routes, user approvals, and public or Telegram publication.

## Next step
Review and commit this bounded patch with separate approval, obtain exact-head CI, then obtain separate approval to migrate the journal and deploy its Worker. Only after verified live artifact and database capability check should the current-cycle approval buttons be activated.

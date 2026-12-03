---
title: AFISHI022 — Olomouc sport photos for new cards
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-03
next_review: 2026-12-04
---

# Agent Report

## Task

Implement the guarded sports photo send for new Olomouc city posters. Base: github main `0516473`. Commit: not created. Merge target: GitHub main. Deploy target: none.

## Files inspected

- Telegram city poster publication and topic routing, sport renderer, team emblem registry, image route.
- The isolated n8n test sheet and current Olomouc editorial packet.

## Findings

- Dynamic sports photos were limited to a historical set of event IDs.
- The Olomouc collector emits match keys that include spaces. The draft review validator rejected them, even though the exact keys were present in the sheet.

## Changes made

- For published, scheduled or rescheduled Olomouc home matches of HC Olomouc and SK Sigma, use Czech canonical team labels and the registered pair of crests. The existing sports renderer is reused. Submit a fetched JPEG using multipart; if the media or emblem is missing, do not send a text fallback.
- Existing posts are left untouched in the new branch; a previously recorded message is not proof of a photo and is flagged as unverified. Historical ID handling and other cities are unchanged.
- In the two inactive n8n test drafts, admitted the narrow existing Olomouc key format. Read-only preview `65926` validated both city cards. Both variants were rendered locally for football and hockey, 1200×900 and 1080×1920.

## Checks

- `pnpm run repo:check`: PASS.
- `pnpm run lint`: PASS with 3 existing warnings.
- `pnpm run typecheck`: PASS.
- `pnpm run build`: PASS.
- `pnpm run test`: PASS; primary suite 2337 passed / 3 skipped and additional suites passed.
- New integration tests: 6 pass (two sports, invalid JPEG, missing crest, previously recorded post, other city). Telegram and database are stubs.
- `git diff --check`: PASS.

## Risks

No production smoke check. The new path uses the already configured image endpoint, which must be checked using the exact event slug before its first authorized release. Old Telegram posts are not migrated or repaired by this patch. Wider sport types and other cities are out of scope.

## Not touched

No commit, push, PR, deploy, publish, credentials, SQL or RLS edits. No production data was written.

## Next step

Authorize the bounded commit and PR separately. After CI and Edge deployment approval, test the exact canonical photo endpoint and use a single owner-approved exact publication through the standard guard.

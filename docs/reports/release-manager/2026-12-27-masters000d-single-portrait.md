---
title: MASTERS000D — Mini App single identity image and hairdresser background
owner: AI Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-27
next_review: 2026-12-28
---

## Task
Owner requested no duplicate icon: if a master photo exists, show only it; otherwise show the profession icon in its place. Restore the hairdresser background. Telegram Mini App scope.

## Files inspected
BeautyProfessionalProfilePortal, serviceArtwork, profile overrides, responsive shell and profile tests; hairdresser 9:16 asset exists in images/services/sheets-9x16.

## Findings
The legacy h1 pseudo-element unconditionally renders a category icon; no actual fallback was mounted when a portrait was absent. Hairdresser lacked a shell background override despite the existing asset.

## Changes made
In the Mini App, hide the legacy pseudo-element, render one fallback in the portrait grid only when there is no valid photo, reset legacy title/address spacing, and apply the existing hairdresser sheet. Add profile rendering regression tests. Preserve desktop web behavior, published profiles and booking contracts.

## Checks
GitHub-only workflow: static source/asset inspection completed. Full CI pending; no independent browser or local pnpm execution. Merge target main; deploy target none pending owner approval.

## Risks
Actual Telegram Mini App rendering requires owner smoke verification after deployment.

## Not touched
Master data, database, authentication, Google Calendar, booking, Vercel/VPS configuration.

## Next step
Exact-head PR CI, then separately approved merge/deployment and Telegram QA.

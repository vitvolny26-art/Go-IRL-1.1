---
title: Atomic Fontconfig setup for share-card renderers
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-09
next_review: 2026-12-16
---

# Agent Report

## Task

Resolve the font configuration race that blocked the automatic VPS deploy of the Wednesday cinema approval change.

## Files inspected

`api/_shared/telegram-share-card-image.ts`, `api/_shared/telegram-share-card-svg.test.ts`, `api/_shared/city-posters-sport-match-artwork.test.ts`, and the exact-main GitHub CI and deploy runs.

## Findings

[CI run 48358291614](https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/48358291614) logged two failures reading an empty Fontconfig file. All renderers truncated and rewrote the same path. A separate JPEG test could also time out while trying to download an optional script font from the network.

## Changes made

- Keep separate paths for different font configurations, keyed by the full XML content.
- Write each new XML into a unique sibling temporary file, then rename it atomically, so concurrent renders cannot see a partially written destination.
- Add a regression test that verifies one renderer cannot change another renderer's font configuration. Make the existing JPEG tests exercise the optional-font fallback without relying on the external font host.

## Checks

The new regression failed on base `d8e5cbc` before the change. Both sports artwork and Telegram JPEG suites passed together three times with fresh temporary directories: 33 tests per run. Repository check, lint (three existing warnings), typecheck, build, full test (2,356 Vitest tests passed, three skipped, plus the secondary test suites) and diff check passed.

## Risks

The same font families and image rendering pipeline remain in place. Verify exact-head GitHub CI before merging; follow the automated VPS job for the merged SHA without triggering a second deployment.

## Not touched

Production runtime, Supabase, n8n, credentials, publication, and deployment configuration.

## Next step

Open a separate PR after explicit approval. No commit has been created for this fix.

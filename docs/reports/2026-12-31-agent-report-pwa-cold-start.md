---
title: PWA cold-start readiness and actual Android acceptance
owner: QA Lead / AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-31
next_review: 2027-01-01
---

## Task
Owner accepted Back and reported that installed PWA does not open without network. Exact TEST head e9d4d99; physical PWA build/origin screenshot requested, not yet available.

## Files inspected
pwaRegistration.ts, app-entry.ts, main.tsx, city-posters/entry.tsx, LaunchPage.tsx, service-worker.js, offline.html, manifest.webmanifest, existing PWA browser and worker regressions.

## Findings
Real hosted e9d4d99 Chromium Android-emulated fresh profile rendered UI before a controlling service worker and cached offline HTML existed. Closing at that point and reopening entirely offline produced ERR_INTERNET_DISCONNECTED. After explicit cache/worker readback (activated, controlled, offline.html HTTP 200), a full browser shutdown/restart offline displayed the four-section viewer; reconnect passed. This proves an initialization race, not yet the exact cause of the owner's device result. Installed PWAs for other origins/older builds are separate and have separate caches.

## Changes made
Start registration once from the common entry before lazy route code; no dependency on window.load. Browser launcher indicates preparing, ready or unavailable using actual worker controller and offline cache match, not a localStorage flag. Existing privacy policy, worker cache behavior, navigation/Back, API and auth remain unchanged. The PWA verifier now checks readiness and restarts the entire Chromium process with the same profile while the local HTTP server is stopped, then opens the launcher under mobile metrics and checks section navigation.

## Checks
Targeted tests 8/8 PASS; full Vitest 3190 passed/4 skipped and all supplementary suites passed; pnpm typecheck, lint (8 existing warnings, 0 errors), build PASS. Final pnpm verify:web-pwa PASS including cold offline mobile-metrics restart, readiness, independent culture entry, deep links, desktop/mobile layout and warm offline navigation. No physical Android acceptance or new hosted deployment yet.

## Risks
Cold launch requires initial online loading until offline ready; operating-system storage eviction, separate install origin, unsupported service workers or first launch offline remain limitations. Cached public summaries only; authenticated mutations still require connectivity.

## Not touched
PR head, main, PROD, TEST Edge, Telegram bot, Vercel deployments, SQL, secrets, private data, Back code, worker cache policy.

## Next step
Confirm actual installed PWA build and explicitly approve commit/push/CI plus isolated TEST Preview on existing PR #1820. Then repeat physical cold-start acceptance.
Commit: not created.

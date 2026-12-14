---
title: INT012.01.04 isolated Chromium E2E
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Run real Chromium against exact generated DEV artifact in existing isolated workflow.
## Changes
Independent loopback HTTP server, hash and manifest verification, three fresh Playwright Chromium contexts, actual React launch dataset/render/viewport, service worker registration/activation/control, Cache Storage inspection, repeated synthetic API requests, network failure denial and offline fallback. Browser routes reject non-origin requests; dead proxy for non-loopback traffic. Pinned Playwright version installed in runner temp, not repository dependencies. Telegram SDK stub is synthetic, not authentication.
## Checks
CI pending at commit time.
## Risks
Browser E2E is not native Telegram WebView. BotFather actual URL remains unverified. External network isolation is browser routing/proxy, not OS firewall. Actual hosting headers and production cache migration not verified. Browser dependency installation requires runner network access. No PROD changes.
## Next
Verify exact CI and original logs, correct failures in DEV, then sync docs.

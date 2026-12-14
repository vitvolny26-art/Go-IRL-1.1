---
title: INT012.01.04 shared DEV build and cache policy
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Implement shared DEV Web/Telegram build identity and restrictive cache policy.
## Findings
Existing React/Vite entry and launch context are shared; official bot source GOirl_bot and startapp links; live BotFather URL not verified.
## Changes
DEV build stamps release ID and full SHA in HTML before artifact hashing, replaces emitted worker only in temporary DEV artifact. Worker caches only a synthetic generic offline page, never network responses; same-origin GET network-only no-store; limited public navigation fallback; removes old GO IRL cache namespaces. No forced skipWaiting. VM regression and existing clientSurface tests wired into isolated CI; HTTP compares actual artifact HTML under two user agents and verifies manifest, worker and PWA scope. Original production source worker untouched.
## Checks
CI pending at commit time.
## Risks
VM is not browser SW lifecycle; HTTP user agents are not native Telegram WebView. Real BotFather URL, browser lifecycle, hosting headers and actual Telegram authentication remain unverified. Offline assets unavailable by design; no production activation. Existing production worker risk remains.
## Next
Verify CI and real isolated browser lifecycle before any deployment.

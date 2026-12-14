---
title: INT012.01.04 Chromium runner compatibility fix
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Findings
CI 49232278246 job 151458747068 failed at Chromium install. Playwright 1.58.2 installed successfully via npm, but ubuntu-latest resolved to Ubuntu 26.04, unsupported by that Playwright browser installer. All preceding regression/build/HTTP checks passed; Browser E2E skipped. HTTP readback 400 files, SHA-256 743fc4a16e400bd728c346477a0df0d919e2a33c72b1d9ecd36b44cb23d1e1e8, five negative scenarios PASS.
## Changes
Pin only isolated DEV workflow runner to ubuntu-24.04, retaining pinned Playwright and all assertions. No production workflow changes.
## Checks
New exact-SHA CI pending. No Browser E2E PASS claimed.
## Next
Verify runner installation and all three browser contexts, then sync docs.

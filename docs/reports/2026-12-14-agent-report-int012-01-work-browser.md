---
title: INT012.01.04 browser verification moved to Work
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
User explicitly rejected browser installation. Remove Playwright npm install, Chromium download, dependency installation and browser invocation from isolated DEV CI. Retain all existing non-browser regression, typecheck, lint, build and HTTP verification. Preserve historical verifier as uninvoked source, not a dependency. Browser E2E is a separate Work / existing Cloud Browser manual verification, not implied by CI success. No production changes. No browser install authorized. Native Telegram WebView, actual BotFather URL and browser cache inspection remain separate acceptance criteria. New exact-SHA CI pending.

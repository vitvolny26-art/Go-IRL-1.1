---
title: PWA automatic registration repair
owner: AI Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-30
next_review: 2026-12-31
---

# Task
Owner approved local PWA repair and tests 2026-12-30 22:25 CET.
Base on open PR #1820: 34eb8cfe22c590821406d92245051aa89529bcce.
Commit: not created. No remote writes, merge or deploy authorized.

## Files inspected
- src/app-entry.ts — routes are dynamically imported.
- src/main.tsx and src/city-posters/entry.tsx — original registration subscribed only to window.load.
- public/service-worker.js, scripts/verify-web-pwa.mjs, scripts/test-service-worker-cache.mjs, existing cache-contract test.

## Findings
On exact TEST Preview 34eb8cf, fresh secure contexts on / and /city-posters showed zero automatically registered service workers even after document.readyState was complete. Manual diagnostic registration activated the worker and offline fallback. Lazy-loaded modules missed the one-time load event. Existing browser verification manually registered the worker, masking this failure.

## Changes
- Shared pwaRegistration.ts checks readyState: immediately registers after load, otherwise attaches a once-only load listener. It prevents duplicate calls per startup; unsupported clients or rejected registration/update do not crash app.
- Existing production-build guard and updateViaCache:none / registration.update() contract retained in both independent entries. Worker and cache strategy unchanged.
- Added five deterministic startup tests; existing artwork cache contract references shared helper.
- Browser verifier now requires **automatic** registration/control, not manual. City Posters is independently checked on a clean second local origin, so main entry's worker cannot mask a broken entry. HTTPS requests blocked during localhost smoke. No real user accounts.

## Checks
- repo:check PASS; git diff --check PASS.
- pnpm run typecheck PASS.
- pnpm run lint PASS, 0 errors/8 pre-existing warnings.
- pnpm run build PASS (normal build; existing Vite warnings).
- pnpm run test PASS: 3186 Vitest passed, 4 skipped; additional repository scripts passed.
- CHROMIUM_PATH=<local Chromium> pnpm run verify:web-pwa PASS: manifest, automatic root and City Posters worker activation/control, deep-link refresh, desktop/mobile shells, offline fallback.
- Independently, actual built local app in clean Chromium contexts: desktop, Android emulation, iPhone13 emulation × root and City Posters = **6/6 PASS** for auto activation/control, offline fallback and online reconnect. No remote request sent (HTTPS blocked).
- Patch verifies against clean exact base.

## Risks / limits
No physical Android/iOS, installed PWA, Safari/WebKit or real Telegram Mini App tested; no public Preview redeploy. The live existing Preview still serves 34eb8cf without this fix. No change to navigation, SW cache contents, auth, SQL/RLS, providers, n8n, production, or source branch.

## Next
Owner approval for one commit pushed to existing PR #1820, exact-head CI, and if separately authorized a TEST Preview retest of automatic registration. Production remains unchanged.

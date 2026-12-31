---
title: Android acceptance reopened — offline and Back
owner: QA Lead / AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-30
next_review: 2026-12-31
---

## Task
Owner observed offline menu-only behavior and Back unexpectedly returning to launcher on Android. Screenshot shows deployed 71ffa25, not TEST candidate 8906485; TEST gateway Android readback for target RPCs showed no requests. Physical acceptance is open.

## Files inspected
App.tsx, main.tsx, telegram.ts, service-worker.js, offline.html, publicActivityPreviews.ts, City Posters event/cinema repositories, OffersCatalog.tsx, INT012.01.04 cache-security contract, existing PWA regression.

## Findings
8906485's offline smoke asserted only fallback text. Application documents/API requests deliberately are network-only. App Back closed details, otherwise returned straight to launcher, ignoring tab history. Logo explicitly represents Home and remains Home.

## Changes made
Local patch based on exact 8906485: App records view transitions centrally, Back pops prior tab, preserves detail/offer handling, logo clears navigation stack. The public read-only fallback has four navigable sections, detail and Back/Home. Existing public loaders project bounded summaries into city/language/domain scoped storage, with 24h TTL and event expiry. No raw response/API caching and no real master data from restricted Services. This is not a complete offline copy of GO IRL; authenticating, booking, private data, admin actions and server mutations require connection. The fallback states its read-only and stale-data limit. Static worker policy remains unchanged; no private storage or new network endpoints.

## Checks
Worker VM 20/20 security regressions PASS. Full pnpm test rerun 3190 PASS, 4 skipped; first run concurrent timeout in existing storeFeedLoading retried in full suite successfully. Final local typecheck, lint, build PASS; final targeted 26/26; updated pnpm run verify:web-pwa PASS (auto worker, direct link reload, desktop/mobile, offline section and Back). Synthetic local Chromium E2E Android (mock actual Telegram BackButton dispatcher) and desktop 2/2 PASS: existing activity and City Posters loaders save public fixtures, online tab Back, actual network loss, offline four domains, card detail/Back/Home, fixture Offers, protected Services refuses injected private fixture, reconnect. No external traffic allowed. No physical Android or iOS evidence for local patch, no hosted Preview evidence.
## Risks
Telegram itself may require a network to launch a closed Mini App. Standalone installed PWA can open cached viewer when worker controls it; only previously downloaded public content is available, and expires. Offers TEST has separate fail-closed Preview restriction; synthetic offline fixture only.
## Not touched
PROD, SQL, Edge, secrets, bot configuration, shared Vercel environment, private profiles, RLS, GitHub main. Commit: not created.
## Next step
After explicit approval, update PR #1820 with one exact commit, run CI and isolated TEST Preview; only then repeat physical Android PWA/Telegram acceptance with visible new SHA.

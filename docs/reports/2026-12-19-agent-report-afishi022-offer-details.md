---
title: AFISHI022 offer tiles and offer detail page
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-26
---

# AFISHI022 offer tiles and offer detail page

## Task
Keep published offers out of Events and route Offers cards to first-party details. Repository base: GitHub main at `8ed7032`. Delivery branch: `fix/afishi022-offer-details`. Merge target: GitHub main. Deploy target: none.

## Files inspected
Offers catalog and public read API, legacy campaign adapters in App, City Posters event repository, public events and search, routing and CI configuration.

## Findings
Shared City Posters storage can contain promotions; the event display was treating these as ordinary events. The Offers tile overlaid copy on artwork and its Details action left GO IRL. A midnight-exclusive campaign end appeared one day late.

## Changes made
Use a cover-only 4:3 tile with an internal details URL. Details uses the available 9:16 portrait, translated description and explicit partner link. Preserve browser reload and Telegram deep link handling, exact offer lookup, planning and sharing. Exclude offers from event feeds without altering canonical offer records or exact event lookup. Disable automatic Vercel deployment on this branch only.

## Checks
Local typecheck, lint, build and tests passed on the approved code. Browser fixture verified internal navigation, portrait, source link, reload, back and unavailable state at 320, 390 and 768 px. Exact-head GitHub CI is recorded on the PR.

## Risks
If a legacy or previously published offer has no portrait, show available artwork without distortion. The production runtime is not part of this PR-only stage.

## Not touched
Production data, Supabase schema, auth, n8n, Telegram workflows, deployment state and main.

## Next step
Review exact-head CI; merge and any deployment require separate authorization.

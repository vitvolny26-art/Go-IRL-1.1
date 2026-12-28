---
title: Agent Report — master web profile and categorized public names
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-28
---

## Task
Restore master artwork and matching script typography across web and Mini App, adaptive feed and detail layout, categorized public names, and Telegram shares opening the exact published profile.

## Files inspected
Master profile CSS, responsive shell, workspace slug editor/storage, launch routing, share handlers, public master RPC and database slug validation.

## Findings
The editor and RPC forced the legacy beauty- prefix; the database already accepts plain valid names. Category-prefixed startapp payloads were not routed. Web hairdresser artwork was absent and mobile browser hid the portrait. The script font depended on an external origin or local system font.

## Changes made
Use bounded categorized slug editing and exact master links, reserve current and former names atomically in PostgreSQL, preserve owner authorization and scope. Recognize old and new Telegram parameters and route into the exact profile, not a catalog. Bundle the OFL Great Vibes font as WOFF2, restore backgrounds and portrait, use monitor-sized feed cards and natural scroll.

## Checks
Initial local 2843 unit tests passed (4 skipped); isolated PostgreSQL-compatible PGlite 12 checks passed including alias collision, authorization and hidden profiles. Chromium fixture verified desktop and mobile layout and mocked Telegram routing, loaded exact bundled font bytes, six price rows; no horizontal overflow. Actual Telegram SDK network/native UI not tested. Final release CI and exact production checks remain required.

## Risks
Production schema update and one scoped Ludmyla slug rename must be explicitly released. Keep former public link resolving to the same profile; verify no change to service IDs, prices, ownership or bookings. No new public database table grants.

## Not touched
Calendar, booking semantics, account roles, social publication, other owners.

## Next step
Exact-head CI, merge, VPS and Vercel release, approved scoped SQL, verify new and former address plus runtime sharing.

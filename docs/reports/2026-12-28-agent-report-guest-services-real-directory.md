---
title: Guest Services example and authenticated catalog
owner: UX Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---

# Agent Report

## Task
Owner clarified: no real masters in the unsigned Services browse surface; show only a clearly labelled, modern sample and a real sign-in path. Explicitly shared public master links remain unchanged.

## Files inspected
Guest runtime, public Services directory, launch preview, Home/For you/Catalog, header city filter, trusted auth and profession artwork.

## Findings
Production 89def46 displayed legacy synthetic Studio Vita on unauthenticated For you and Catalog. The unapproved previous draft that would show real public masters to guests is superseded.

## Changes made
Dedicated static sample card with existing hairdresser artwork, TEST/EXAMPLE badge, illustrative service/time/price, six language copies and actual Google/Telegram sign-in. No professional ID and no booking controls. Guest Home, For you, Catalog and launch master preview use the sample; city filter and counts do not reveal actual masters. Central directory guard prevents real list requests and fixtures in deployed unauthenticated browsing, while trusted sessions retain real cards. Local developer mode remains available outside guest preview.

## Checks
Full local test command PASS: 2,866 Vitest tests, 4 skipped, all script gates; 6 language render tests PASS. repo:check, lint (4 existing warnings, no errors), typecheck, production build with legacy-demo flag, bundle budget and diff check PASS. Desktop 1280×535 and mobile 390×844: launch preview, Services Home, For you, Catalog each show one labelled sample with both auth actions, no real master slug/name and zero public directory RPC requests. Two direct master route fixture checks PASS; links still resolve. No horizontal overflow. Screenshots reviewed. Production release pending owner authorization.

## Risks
This is a browse-surface UI gate, not a change to Supabase RPC or sharing permissions. The existing intentionally published direct share pages remain accessible; no SQL or backend security policy changes.

## Not touched
Actual profiles, data, booking operations, direct public master links, SQL, auth provider configuration, Telegram and production settings.

## Next step
Run local QA and request release authorization before committing.

---
title: Agent Report — portrait containment and Telegram master JPEG
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-28
---

## Task
Correct overlapping web portrait and repair master card sharing in Telegram.

## Findings
The late-loaded desktop portrait rule forced 270px regardless of the identity grid width. Browser fixture reproduced overflow into the price text column: 43px at 960px screen width and 23px at 1024px. Retired master name beauty-ludmila rendered the public profile correctly but returned HTTP 404 from the JPEG endpoint because share lookup only matched the current slug. The browser file helper also required /s/ names while current cards use /master/category/name. Unsupported native Telegram clients fell through to URL-only sharing. Read-only production check found both master cards ready, six localized JPEGs each, public assets return HTTP 200 image/jpeg.

## Changes made
Bound the desktop portrait and text to its actual grid column. Resolve current and retired names through the same published master RPC with ambiguity checks. For Telegram fallback, serve the master's persisted localized JPEG, show an explicit preview and file share/download paths, and preload the native share file to keep the user gesture. Preserve direct Telegram prepared-message sharing; never send automatically after cancellation.

## Checks
Browser fixture seven viewports 320–1440 now zero overlap and zero portrait overflow. Focused share and portrait regessions PASS; final full CI and actual release readback required. Actual Telegram native client send not yet confirmed.

## Risks
Telegram clients without native shareMessage need a second explicit share action or manual file attachment; unsupported clients cannot be made to silently send files. Do not claim a message has been delivered.

## Not touched
Supabase schema/data, profile ownership, prices, slots, booking, Activity share handlers, Meta social publication.

## Next step
Release after explicit approval and GREEN CI; verify actual JPEG aliases and desktop profile.

---
title: Agent Report
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-31
next_review: 2027-01-07
---

# Agent Report

## Task

Stop the app from requesting all event data twice when an event card or an event opens.

## Files inspected

- `src/App.tsx`, `src/verticals/SportVertical.tsx`, Supabase API log

## Findings

- Sport cards and sheets are in a separate file. While it loaded, the app rendered the complete generic card or sheet as a placeholder. It requested everything, was replaced about 250 ms later, and the sport view requested everything again.
- React shows a lazy placeholder on first use even if the file is already downloaded, so opening a sport event always did this once per app start.

## Changes made

- `src/preloadedLazy.ts` loads the file together with the app and renders its components at once when it is ready.
- The placeholders are skeletons and request nothing. The sheet placeholder can be closed.

## Checks

- Unit tests, typecheck, build, CI.

## Risks

- The sport file is also fetched when a visitor sees no sport event.

## Not touched

- Event data, card and sheet design, server and database.

## Next step

Release, open an event on a phone and compare the API log.

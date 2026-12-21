---
title: Volleyball Trainer target plane release
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-21
next_review: 2027-01-21
---

## Task

Correct goal/landing/scoring alignment on the existing /training route. Repository vitvolny26-art/Go-IRL-1.1, PR #1683, branch training/target-plane, merge target main, delivery Vercel go-irl-1-1.

## Files inspected

Public training JS and CSS at PR base 337097a; Vercel route config; existing PR head a37fab0; GitHub workflow and Vercel Preview event log.

## Findings

The prior candidate drew the target in one coordinate system and awarded hits in another. Exact-head Preview a37fab0 stopped at preview_supabase_test_binding_required, before serving a page.

## Changes made

Calibrate the perspective polygon against the sand and painted lines in each original WebP. Use a centered 16:9 overlay with the same cover projection as the background, and test landing points against that same polygon. The ball and landing marker use the same coordinates. Preserve three WebP scenes, the ten-serve series, restart, and duplicate-click guard. Skip the automatic Vercel Preview for this review branch only; keep production and the database isolation guard unchanged.

## Checks

Local focused JavaScript harness: 30 simulated serves, 10 per position; exact alignment of arrival and landing marker; hits/misses/out; three series resets and three WebP references. GitHub CI and production smoke are separate release evidence.

## Risks

The serve series is scripted and does not validate camera, player motion, or a physical court.

## Not touched

DNS, domains, Preview protection, databases, auth, secrets, the Trainer repository, and other routes.

## Next step

Require green CI on the exact new head, then one authorized Vercel Production release. Verify the public /training page and retain previous production 337097a as the rollback reference.

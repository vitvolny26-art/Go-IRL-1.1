---
title: Volleyball Trainer serve demo update
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-21
next_review: 2027-01-21
---

## Task

Refresh the existing public screen at https://go-irl.fun/training with the approved training snapshot.

## Files inspected

Exact trainer snapshot a881643398ca157c2ce57da96f74d3ea6e9bdbf5, trainer delta since faeea4e, and the existing GO IRL static route and served script.

## Findings

The new snapshot changes only app.js and style.css. The public route currently serves the prior snapshot, and the generated Vercel Preview hostname requires Vercel sign-in. Existing static routing is retained.

## Changes made

Sync the two static files, retain the original three WebP assets and disable Preview for this review branch.

## Checks

Simulated DOM check passed for three position selections, the 900 ms flight transition, duplicate-click guard and incrementing counters. The release requires exact-head GO IRL CI and production browser checks.

## Risks

This is scripted feedback: each demo serve is a hit. It does not evaluate real serves or use cameras.

## Not touched

DNS, routing rules, database, access protection, the trainer repository, and other GO IRL application pages.

## Next step

After CI, publish once to Vercel Production and verify a shot end to end on the public URL.

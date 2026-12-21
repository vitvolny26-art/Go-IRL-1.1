---
title: Smaller cross-court volleyball training target
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-22
next_review: 2027-01-22
---

## Task

Update the public GO IRL /training screen: left and center serves aim at the far-right corner; right serves aim at the far-left corner.

## Files inspected

Current Vercel Production base eec0a26, the existing public JS/CSS, the 16:9 WebP court frames, and Vercel branch rules. Trainer commit 753aa33 informed intent only; its JS and PNG references were not copied.

## Findings

Public /training already routes to this project's static build. No domain or Vercel access change is needed.

## Changes made

Use smaller, image-calibrated polygons for the three perspectives. Keep the same polygon for rendering and hit scoring. Hide the landing marker until a shot finishes. Disable only the new review branch's automatic Preview; production routing and security settings are unchanged.

## Checks

Local focused check: 30 simulated serves, 10 per position, opposite corner mapping, reduced polygon area, hit/miss/out, reset and original WebP references. Require exact-head CI and public smoke before marking release complete.

## Risks

This is a scripted serve exercise, not physical tracking.

## Not touched

DNS, domain, route, cameras, databases, and the separate trainer repository.

## Next step

After green exact-head CI, merge once into main and wait for the existing Vercel Production Git deployment. Check the three positions on the public page. Rollback reference is eec0a26.

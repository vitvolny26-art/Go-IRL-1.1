---
title: Static Volleyball Trainer route
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-21
next_review: 2027-01-21
---

## Task

Serve Volleyball Trainer at `https://go-irl.fun/training` without moving the domain or merging the trainer working branch.

## Files inspected

GO IRL Vite public directory, Vercel rewrites and root service worker; trainer source `faeea4e108ed8a4373369d7838bbe8c16ce1e7a4` from `training`.

## Findings

The fallback currently serves the GO IRL home shell for this path. The current trainer presentation uses neither a backend API nor external assets.

## Changes made

Copy the position picker, stylesheet, script and three original WebP files from the exact trainer source. Use explicitly scoped static URLs in HTML and add one rewrite before the existing fallback. The trainer working branch remains the authoring source; future changes are not automatically published.

## Checks

Local `pnpm exec vite build` passed. Six static outputs matched their prepared inputs; each WebP matched the source repository and decoded at 1536 by 864. Existing rewrites are unchanged. Local repository check, lint, typecheck, build, tests and bundle budget passed. Exact-head GitHub CI and production smoke not yet run.

## Risks

The route publishes the serve-position demo only, not camera capture or telemetry. Corporate network reachability has not been tested.

## Not touched

DNS, deployment protection, authentication, databases, service worker, and the trainer repository.

## Next step

Run exact-head release checks, publish to the existing Vercel GO IRL project, and verify public HTML, three image responses and GO IRL home.

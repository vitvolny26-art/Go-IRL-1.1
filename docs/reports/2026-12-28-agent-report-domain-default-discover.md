---
title: Agent Report — Domain default recommendations
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2027-01-04
---

# Agent Report

## Task
Open the existing For you (discover) tab first when entering Services or Activities; keep Home and Catalog selectable independently.

## Files inspected
MainSurface, LaunchPage, appDomainRoutes, store, guestAppRuntime, launchSurface, App, guest demo and deep-link contracts.

## Findings
The launcher changed the path without resetting the shared tab, so a preceding tab could carry over; a direct domain load initialized the store to Home.

## Changes made
One exact domain route policy; direct entry, launch click and history traversal initialize discover while clearing a stale catalog category. Same-path auth refresh does not reset a manually selected tab. Existing deep links and other domains retain their behavior.

## Checks
Base main 9877cd9. Repo hygiene PASS. Lint PASS (0 errors, 4 pre-existing warnings). TypeScript, build, bundle budget and full test command PASS (2896 Vitest tests passed, 4 skipped, script suites passed). Local synthetic guest and trusted-provider browser contexts at 1280 and 390 CSS px: 48 assertions PASS across both domain paths and launcher clicks, explicit Catalog/Home, auth refresh and history return. No production writes.

## Risks
New initial Discover view may display an empty recommendation list where no real events exist; existing catalog remains independently reachable. Rollback: revert task commit if required.

## Not touched
Authentication, authorization, event or master data, booking, sharing, public links, database, infrastructure.

## Next step
Await exact release approval. Merge target GitHub main; deploy targets VPS and Vercel only after exact-head CI green and explicit authorized release.

---
title: Agent Report
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-30
next_review: 2027-01-06
---

# Agent Report

## Task

Speed up application startup and load only the activities a user needs.

## Files inspected

- `public/service-worker.js`, `src/store.ts`, `src/App.tsx`, `src/guestAppRuntime.ts`
- Consumers of `activities`, `joinedIds` and `participantHistory`

## Findings

- The service worker bypassed every cache for application files, so each start downloaded them again.
- Every refresh loaded all activities and all members. On 2026-12-30 production had 135 activities, of which 1 was upcoming, and 210 member rows.
- Those two requests had no paging, so rows beyond the API limit would have been dropped silently.
- A refresh ran on focus, on blur and on visibility change, and once for every realtime event.

## Changes made

- Build files with a content hash are stored on the device, up to 200 files. HTML and API responses are still never stored.
- Service artwork is revalidated instead of downloaded again.
- The feed loads activities from the last 7 days onward, page by page, with the members of the visible ones only.
- The user's own memberships are loaded separately, so history, join state and past chats keep working.
- Overlapping refreshes are shared, realtime bursts are grouped, and leaving the window no longer triggers a refresh.

## Checks

- `node --test scripts/test-service-worker-cache.mjs`: PASS
- `node scripts/repo-check.cjs`: PASS
- `pnpm run lint`, `build`, `test`, `typecheck`: run by CI on the pull request, because the package registry is unavailable in the agent workspace

## Risks

- The first start after the release still downloads the application once.
- The effect was not measured on a real device.

## Not touched

- Database, edge functions, n8n, secrets.

## Next step

Collect client errors, so failures on user devices become visible.

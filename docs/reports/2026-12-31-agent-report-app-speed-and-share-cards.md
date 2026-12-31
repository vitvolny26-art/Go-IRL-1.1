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

Find remaining bugs in the app from production logs and code, and fix them.

## Files inspected

- Supabase API, database and function logs of the last 24 hours, database advisors
- `api/_shared/activity-share-card-storage.ts`, `src/store.ts`, `src/App.tsx`, `src/profile/*`
- `src/components/OrganizerEventDetailsPortal.tsx`

## Findings

- The share card bucket accepts only JPEG, but the card version was saved as text. Every save failed: cards were drawn again for each message and share, and `persist-event-cards` always answered 503.
- Profiles were loaded through a new repository each time, so its cache never worked and the organizer picture was downloaded again on every screen.
- Returning to the app replaced the event list with placeholders and lost the scroll position.
- The open event was looked up by title and description. Repeated events share both.
- The health check read the whole pg_cron run log, which is never cleaned (30,800 rows since July).
- Five indexes were exact copies of others.

## Changes made

- The card version is a hash of everything drawn on the card and is stored in a type the bucket accepts.
- One profile repository per signed-in user; an avatar link is reused for 50 minutes.
- Placeholders appear only on the first load for a user.
- Event sheets carry their id, and the lookup uses it.
- Migration `20261231180000`: daily cleanup of the run log after 14 days, a faster health check, duplicate indexes removed, one policy reads the token once.

## Checks

- Schema rebuild, unit tests, CI.

## Risks

- A change to the card design must raise `cardDesignRevision`, otherwise stored cards keep the old look.
- A changed profile picture can take up to 30 seconds to appear for others who are already in the app.

## Not touched

- City posters and cinema, open pull requests of others, the bot function.

## Next step

Apply the migration and release, then compare the number of requests per opened event.

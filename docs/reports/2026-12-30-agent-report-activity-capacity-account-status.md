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

Enforce activity capacity in the database and stop a blocked account from reactivating itself.

## Files inspected

- `src/store.ts`, `src/userPreferences.ts`
- `supabase/schema.sql`, onboarding gate, provider join and join review migrations
- Telegram join callbacks and signed invitation join

## Findings

- The insert policy for `activity_members` did not check capacity. Direct joins could overbook an activity.
- `authenticated` could update every column of its own `app_users` row, including `status`.
- Protected writes already require `status = 'active'`, so closing the self-update makes a block effective for them.
- The client updates only `language_code` in `app_users`.

## Changes made

- Migration `20261230170000_activity_capacity_and_account_status_guard.sql`: capacity trigger with an activity row lock, and column-level update rights on `app_users`.
- The client shows a database `event_full` rejection as a full event.
- Contract test for both rules.
- Applied to the production database on 2026-12-30 with owner approval, recorded as version `20261230151841`.

## Checks

- Local PostgreSQL 16 with a partial schema replay: 40 parallel joins for 3 places gave 3 members; upsert, promotion from waiting and self-reactivation were also checked. PASS
- Production preflight: both gaps confirmed, no conflicting triggers, no overbooked activities. PASS
- Production check after applying, in a rolled-back transaction: third join for 2 places rejected with `event_full`, own `status` update denied, `language_code` update allowed. PASS
- `pnpm run lint`, `build`, `test`, `typecheck`: BLOCKED — package registry unavailable in the agent workspace
- `node scripts/repo-check.cjs`: PASS

## Risks

- The repository migrations do not fully reproduce production.
- Activities that are already overbooked keep their members and accept no new ones until a place is free.
- A blocked account can still sign in and read.

## Not touched

- The TEST database, edge functions, n8n, secrets.

## Next step

Restore the missing schema history in the repository from the production migration records.

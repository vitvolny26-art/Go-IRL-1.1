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

Make the production database structure reproducible from the repository.

## Files inspected

- All files in `supabase/` and the production migration history (271 entries), read-only

## Findings

- 66 of 238 repository SQL files failed on an empty database.
- 53 migrations applied to production are missing from the repository.
- The production history alone is not enough either: 27 entries failed on an empty database because they depend on changes made outside it or on live rows.
- The reminder job still calls `go-irl-1-0.vercel.app`. It answers 200, so that old deployment must stay online until the address is changed.

## Changes made

- `supabase/baseline/production_schema.sql` and its README
- `scripts/supabase-rebuild/` with a platform stand-in, rebuild script and smoke checks
- `Supabase rebuild` workflow for pull requests that touch the database

## Checks

- Rebuild on local PostgreSQL 16: PASS
- Catalog comparison with production: 5307 objects. One platform grant is absent, 8 check constraints differ only in formatting, and one function holds placeholders on purpose.
- Rebuild rejects a broken newer migration and a remote server: PASS
- Scan for secrets, emails, phone numbers and tokens: none found
- `pnpm run lint`, `build`, `test`, `typecheck`: BLOCKED — package registry unavailable in the agent workspace

## Risks

- PostgreSQL 17, the production major version, is checked only by the workflow.
- The baseline does not restore data. See its README for the full list of exclusions.

## Not touched

- Production and TEST databases, existing migrations, n8n, secrets.

## Next step

Load only the activities a user needs and allow the browser to cache application files.

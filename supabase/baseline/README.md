---
title: Production Schema Baseline
owner: Supabase Steward
status: Active
source_of_truth: true
last_review: 2026-12-30
next_review: 2027-01-30
---

# Production Schema Baseline

`production_schema.sql` is the structure of the production database on 2026-12-30: schemas, tables, functions, constraints, indexes, views, triggers, row level security, policies, grants, realtime tables and storage buckets.

It exists because the older files in `supabase/migrations/` cannot rebuild the database on their own: 53 migrations applied to production were never committed, and some committed files were changed or applied under another version.

## Rebuild

Start a new empty local database, set the standard `PG*` variables and run:

```bash
scripts/supabase-rebuild/rebuild.sh
```

The script loads a small stand-in for Supabase, the baseline, and every migration newer than `20261230170000`, then checks row level security, activity capacity and account status protection. It refuses to run against a remote server. The `Supabase rebuild` workflow does the same on pull requests that touch the database.

## Restoring a real project

1. Create an empty Supabase project.
2. Run `production_schema.sql`. Do not run `platform-stub.sql` there.
3. Apply newer migrations.
4. Restore what the baseline does not contain, listed below.

## Not included

- Any table rows. User data and catalogue data come only from Supabase backups.
- Vault secrets, Edge Function secrets, Auth settings and Edge Function deployments.
- Scheduled jobs. Production has five: `go-irl-reminder-worker`, `go-irl-city-posters-maintenance`, `goirl-int005-oauth-expired-cleanup` (every 15 minutes), `go-irl-promotion-notifications` (every 5 minutes) and `kino007a-cinema-publication-approval-sunday` (Sunday 18:00 UTC).
- Owner identifiers in `go_irl_sites_chatgpt_owner_account`. They are placeholders here, so restore the real values privately before using that function.

## Rules

- Give new migrations a 14-digit version greater than `20261230170000`.
- Do not edit the baseline by hand. Capture a new one from production and update `baseline_version` in `rebuild.sh`.

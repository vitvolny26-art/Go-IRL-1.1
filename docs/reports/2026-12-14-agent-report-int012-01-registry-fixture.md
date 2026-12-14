---
title: INT012.01.07 isolated release registry
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
DEV registry SQL fixture and regression, no connected database writes.
## Files inspected
Release manifest, existing provider inbound idempotency migration, cinema source registry view, isolated CI and TEST table inventory.
## Findings
TEST inventory 110 tables, 62 public. No dedicated release registry identified; audit_log has generic action metadata. Reuse unique keys, private schema and invoker patterns, not business tables.
## Changes made
Three fixture tables, forced RLS, internal reader/writer/guest roles, append-only grants, exact replay and conflict detection, consistent MATCH guard, no public RPC. CI uses existing runner PostgreSQL binaries and a fresh Unix socket cluster, no additional installation. 
## Checks
Remote exact-SHA CI pending. Local PostgreSQL binaries unavailable. No claim of SQL PASS.
## Risks
Trusted writer evidence authenticity not proven; MATCH validates build/hash only, not full compatibility, freshness or runtime. Role fixture is not live Supabase JWT/RLS integration. Concurrent duplicate test and retention policy pending. Runner may lack preinstalled server binaries; fail closed, do not install. SQL is not a migration.
## Not touched
Supabase TEST/PROD data or schema, main, production workflows, deploy, secrets, VPS.
## Next step
Read CI results and test logs. Review live authorization mapping separately before any migration.

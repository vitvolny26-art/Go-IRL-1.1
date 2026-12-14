---
title: INT012.01.03 isolated release approval gate
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Implement isolated exact-SHA release admission and atomic concurrency reference gate.
## Findings
Existing production VPS manual dispatch bypasses wait-for-CI. No changes to that workflow in this task.
## Changes made
DEV-only policy binds request, current head, checkout, CI workflow/repo/ref/event/run/attempt/required steps/artifact, fresh CI and approval to exact release. Both triggers use same gate. SQLite BEGIN IMMEDIATE serializes acquisition, durable consumed approval/release unique keys prevent replay, owned release lock cannot expire automatically. Eight independent workers test contention. No deploy callback, production connector or credentials.
## Checks
CI pending at commit time, existing DEV regression extended.
## Risks
Reference model only: trusted evidence is injected synthetic fixture, not authenticated GitHub API or real reviewer attestation. Approval identity, latest attempt and head freshness must be acquired server-side and rechecked at actual dispatch; SQLite local lock does not coordinate distributed production adapters. Finish ownership is a fixture contract, not authentication. Production gate remains unmounted. No bypass protection claimed for actual VPS/Vercel workflows. Future integration requires authoritative evidence adapter, protected environment, shared transactional lock and separate explicit production approval.
## Not touched
main, active production workflows, VPS, Supabase, Vercel, n8n, Sites, Telegram, credentials.
## Next step
Verify exact CI and implement authenticated evidence and distributed lock contract in DEV.

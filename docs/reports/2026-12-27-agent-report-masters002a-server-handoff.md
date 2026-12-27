---
title: MASTERS002A server and private handoff verification
owner: QA / implementation
status: Draft
source_of_truth: false
last_review: 2026-12-27
next_review: 2026-12-28
---

## Task
Correct the server-booking branch 14b15b2, without production mutations or releases. Main readback 122c790.

## Findings and changes
Actual TEST function restricts booking to the owner rather than the client; uses nonexistent pg_advisory_xact_lock(bigint,bigint); full migration sequence has an incompatible return-table signature (42P13) and misses default/index evolution. Corrected local draft uses authenticated client identity equality, canonical public availability, server duration and buffer, a master-wide transaction lock, scoped idempotency, qualified RETURNING, and owner-only read/transition. New availability excludes technical reservations. Exact allowlist for private handoff file; explicit OS share/download and owner-scoped local import checked against live technical booking receipt. No private records are sent through GO IRL. Confirm is disabled before local receipt. Existing personal CRM/Zoho and ownership transfer excluded.

## Checks
- PostgreSQL 17.12 isolated synthetic fixture with two physical sessions and Supabase-style authenticated role/claim emulation: 13/13 including overlapping concurrent starts, one winner, retry, owner visibility and confirm, anonymous table rejection, all five migrations applied. In addition, Supabase-fork PostgREST 17.2 (pinned verified checksum) + local PostgreSQL 17.12 with actual ephemeral signed HS256 JWT and native concurrent HTTP requests: 10/10. Real TEST Supabase role/claims transaction: 9/9, rolled back, no fixture persisted. No real user or signing secret accessed.
- Chromium client and separate master/other browser contexts: file generation, foreign-owner rejection, master import and reload persistence, no network request containing synthetic personal fields: 4/4. Actual OS messenger delivery and physical mobile device not yet tested; direct transfer requires user to send/import, never automatically claims delivered.
- Local repo hygiene, lint (0 errors, 4 existing warnings), typecheck, build and full tests PASS on branch draft. No commit, CI or production release.

## Remaining gates
Fresh main 122c790 full gates PASS. Legacy PII ingress guarded cutover included as third migration; empty legacy table precondition rechecked at release. Actual TEST role/claims smoke and isolated signed HTTP smoke passed. Physical mobile end-to-end and Google OAuth privacy alignment separate downstream gates. Do not apply SQL or release until allowed and these gates are passed. Local-only direct handoff is semi-automatic; automatic offline delivery needs master-controlled CRM/inbox. The pending reservation status is not proof of actual receipt.

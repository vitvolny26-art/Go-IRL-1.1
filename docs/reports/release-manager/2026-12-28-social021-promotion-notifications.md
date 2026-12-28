---
title: SOCIAL021 — Private two-sided promotion consent notifications
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-28
---

## Scope and evidence
Viktor's lifetime consent was genuinely accepted 28 Dec 2026 at 23:34:53 Prague. The SOCIAL020 request notice was scheduled but cancelled before the 15-minute reminder worker ran; the requester never got a decision notice. Both private primary Telegram routes were verified ready/opted in. The FB/IG publication and all consent/campaign records must remain unchanged.

Base main cdad16a. New SOCIAL021 feature uses the existing event_notifications durable outbox and Telegram bot: one owner request; exact owner and original requester's decision receipts for acceptance/decline/revocation/closure; route-unavailable terminal evidence and requester warning. Existing request message is suppressed if the owner already responded, but the owner decision receipt remains. No client PII, new bot, public channel, new endpoint, or changes to posts.

Install the migration disabled. A new authenticated mode on the existing reminders API claims only promotion Telegram notices; the generic claim excludes that lane while enabled. Exact row locks, deduplication keys, delivery receipts, terminal ambiguous lease quarantine (no blind duplicate send); explicit 429 can retry. pg_net schedules an asynchronous wake on outbox insert, with a minute-level fallback only when due rows exist; existing reminder cron unchanged. Owner/admin delivery failures are visible in the admin status panel. Secret read server-side from existing Vault only, never returned. HEAD capability is versioned; only after both production targets confirm the exact code may database administrator enable the bounded schedule. Rollback: configure(false), restore prior broad request route; new decisions remain queued for explicit recovery without unsafe resend.

## Preliminary verification
- Local PGlite 22/22 PASS, isolated fixtures, no provider calls.
- Actual TEST PostgreSQL transactional isolated-schema fixture: real production generic claim definition, real migrated predecessor auth/consent logic, 23 assertions PASS; fake vault/net/cron only; rolled back. No TEST provider messages.
- Focused Vitest 13 PASS; full Vitest 2949 passed / 4 skipped, auxiliary suites PASS; repo check, diff check, TypeScript, lint (0 errors, 4 pre-existing warnings), build and bundle PASS. Exact-head remote CI still required.
- After production release, replay one genuine existing Viktor accepted decision with exact ID using the idempotent stored procedure and verify actual Telegram receipt to each recipient. No new consent request, enrollment, social publish or Stories. No test message to unrelated accounts.
- GitHub PR/CI, merge, disabled PROD SQL, authorized VPS/Vercel and activation pending at this report snapshot.

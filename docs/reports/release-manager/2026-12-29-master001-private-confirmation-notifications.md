---
title: MASTER001 private confirmation notifications
owner: Release Manager
status: TEST verified; release pending
source_of_truth: false
last_review: 2026-12-29
---

# MASTER001 Telegram notifications

Base main 61ab395. Real same-owner request was created by superadmin but produced zero event_notifications; both selected owner and requesting administrator have a configured/consented ready Telegram route. SOCIAL021 covered promotion consent only. Existing Edge notified admin directly only after candidate claim, without durable delivery.

## Bounded fix
- Existing SOCIAL021 worker, cron */5, async wake, provider receipt and ambiguous-outcome quarantine; no extra bot, route, cron or environment variables. A distinct private kind and independently disabled control until verified worker/Edge.
- Trigger on selected admin-targeted ownership requests: candidate request, after authentic claim requester receipt, after approved/rejected/revoked candidate receipt. Exact transfer ID/stage/recipient idempotency, stale pending requests cancelled, route failure recorded and original admin warned only while current. No unrelated backfill. Legacy self-service transfer flow unchanged.
- Telegram URL contains only non-secret request UUID, not raw token/hash. Existing claim page and Edge accept it exclusively with trusted current Google session, live selected Google identity, exact candidate and existing bind/CAS/privacy approval checks. No direct SELECT grants on transfer data. Server-side wrapper invokes original RPC with internal hash. Existing bearer-link path remains; targeted durable delivery suppresses old direct duplicate notification when enabled.
- New lane disabled during deployment. Activate only after exact CI, PROD migration/ACL, Edge code/unauthenticated guard and VPS/Vercel live runtime checks. User authorized one existing SFN request recovery only; verify live pending and route, enqueue idempotently; validate Telegram provider_message_id without displaying the ID. No campaign or owner approval.

## Verification
Real Supabase TEST isolated transaction with exact base function bodies schema-qualified into a temporary schema; production pg_net/vault replaced by inert fixture, no real external call. Verified disabled gate/no wake, secret-free exact path, one request, selected Telegram IDs, lease dedup, foreign claim denied, genuine synthetic claim and separate admin approval, final receipt, role/profile byte-equivalent, no-route cancelled and admin failure warning, ACL denial, no campaign, rollback schema removed. PROD preflight fingerprints recorded and checked by migration. Local targeted tests 15/15, full preliminary Vitest 3031 passed/4 skipped and supplementary checks, repo hygiene/typecheck/lint/build passed. Final lint (0 errors, five unchanged warnings), TypeScript and targeted tests PASS; Deno 2.9.10 check PASS with local npm import map to exact installed @supabase/supabase-js 2.108.2 (direct esm.sh egress unavailable). Final exact CI required.

## Rollback
Disable master001 notification control first (no new lane sends; existing authorizations retained); old Edge and prior frontend deployment can be restored. Do not delete outbox receipts or alter profile/ownership. Preserve additive migration history; restore prior exact functions/kind constraint only after safe removal of new-kind handling, no destructive history rollback.

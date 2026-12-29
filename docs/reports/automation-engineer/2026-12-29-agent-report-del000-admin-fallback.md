---
title: DEL000 Admin Fallback — TEST Security and Release Candidate
owner: Automation Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-29
next_review: 2026-12-30
---

# Agent Report

## Task

Prepare the existing DEL000 bot-first Telegram expiry consumer for a separately authorized administrator fallback. Base `a0c11f1` includes unrelated R06 #1812; DEL000 source verified unchanged from `5a0574d`. Owner authorized commit, push, Ready PR and CI only. No merge, production SQL, deployment or activation.

## Files inspected

- Existing MTProto consumer, read-only probe, city route and City Posters publication contracts.
- Existing hourly DEL000 workflow, CI, TEST ledger constraints and privileges, Telegram Bot API and MTProto delete semantics.

## Findings

Telegram denied bot deletion of 25 expired posts. Owner authorized manual removal; independent run 52614912228 verified all 37 absent; guarded ledger reconciliation closed exactly 37. Three future publications were preserved. Admin fallback must not reopen historical rows or infer deletion from missing messages.

## Changes made

- Eight scripts implement strict admin fallback policy, provenance, exact one-row claim/closure, scoped connection validation and synthetic tests. Separate job appended to existing scheduled workflow; defaults off, exact main only, protected environment, no service-role key or bot token in admin job.
- `scripts/qa/del000-admin-fallback-rpc.candidate.sql` is the TEST-validated inactive SQL candidate, intentionally **not** placed in automatically applied migrations. `scripts/qa/del000-admin-fallback-sql-rollback.sql` is the exact isolated TEST transaction. Neither is invoked by CI or this PR; apply SQL only with later explicit approval.
- Existing CI now includes Deno native JSR typecheck and isolated security tests. No new workflow or schedule.

## Checks

- TEST rollback SQL PASS: 15 synthetic rows, 3 intended changed, 12 untouched; zero retained TEST events/ledger rows, no RPC/schema/grant persisted. Anon/wrong UID/off/observe/route/fence/limit/claim/replay/stale/finish/protected row guards tested.
- Node isolated security tests: 28/28 PASS on candidate; Deno 2.9.7 with pinned real `@mtcute/deno` and `@mtcute/core` 0.32.2 via official npm.jsr.io mirror: 8/8 portable tests PASS, four additional mirror-only actual PeersIndex tests PASS earlier. Full worker typecheck PASS via mirror. Native direct JSR cloud fetch Connection refused; exact-head CI uses original JSR imports and must pass.
- Actual Deno entrypoint off/invalid mode/wrong origin PASS with no network permission.
- Local fresh main (a0c11f1): pnpm lint PASS (0 errors, 8 console warnings), typecheck PASS, build PASS, full pnpm test PASS (3156 Vitest passed, 4 skipped, additional suites PASS), repo hygiene and bundle budget PASS, diff check PASS.

## Risks

Dedicated Telegram user session and narrow Supabase Auth identity are not configured. Normal authenticated app-public grants remain available under existing RLS; verify the technical account has no GO IRL ownership or staff/admin mapping before use. SQL candidate has independent off/observe/delete gate and exact approved route and UID. Real Telegram deletion remains untested, must use disposable test group and exact synthetic post only after explicit account and deletion approval. No personal session reuse, no bot permission bypass, no auth or RLS changes outside DEL000 scope.

## Not touched

PROD, Edge v129, Vercel, VPS, n8n, existing bot token, credentials, personal Telegram session, accounts/permissions, production messages and previous 37 closed records. No SQL applied in this PR, no real deletion or publication.

## Next step

Exact-head hosted CI with native JSR. After CI, separately authorize any merge and disabled SQL, then configure dedicated TEST account and test group, observe first, one controlled synthetic deletion only on explicit approval. Production activation is a later independent gate.

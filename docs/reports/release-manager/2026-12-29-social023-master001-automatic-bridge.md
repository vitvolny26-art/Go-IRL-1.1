---
title: SOCIAL023 MASTER001 to SOCIAL022 automatic bridge
owner: Release Manager
status: Local proposal verified
source_of_truth: false
last_review: 2026-12-29
---

# Scope

Base c96a0c4. Existing SOCIAL022 handles newly published profile state changes and real owner consent, but same-owner MASTER001 approval deliberately never updates the profile. Manual SOCIAL019 lifetime acceptance lacks a matching auto job. Real Ludmila manual workaround completed 2/2 on 29 Dec; do not backfill or republish it.

## Implemented locally

- Separate disabled SOCIAL023 control, genuine approved targeted MASTER001 state trigger, current owner evidence and active published master in verified Olomouc destination. Existing open waiting-card job reused; missing card/service remains a waiting-card condition rather than losing the request. No profile write/backfill.
- Exact manually prepared lifetime consent accepted by actual owner: adopt its request ID into existing SOCIAL022 ready_review, only verified eligible current owner/profile/catalog/asset, no active campaign, existing untouched waiting-card job safely cancelled. Other in-flight job or missing exact asset produces deduplicated administrator warning; do not corrupt an active review. Existing normal SOCIAL022 owner-consent transition remains unchanged.
- Private MASTER001 admin receipt contains public master name and queue counts; new flag enables two Telegram buttons plus Admin fallback. Only existing authenticated Telegram webhook can reach callback handler; checks exact private chat/sender/message, stored sent notification receipt and selected live Telegram route/identity, current active superadmin role, request candidate/state/expiry, service-only RPC, real existing decision procedure, idempotent terminal repeat. No forged callback, no privilege escalation, no bearer token or new endpoint. Removes buttons only after real approved/rejected result. Owner Google claim remains required.
- Existing one-slot ordered SOCIAL022 moderator review, explicit rights approval, FB then IG feed-only, exact provider readbacks and approval cleanup. No new bot, cron, n8n graph, AI generator, or automatic approval. Future exception handling does not silently bypass active reviews.

## Evidence

Local PostgreSQL-WASM 14/14, actual MASTER001 and SOCIAL022 event functions with isolated supporting fixtures/inert wakes, exact preflight fingerprints. Covers disabled/no backfill, pending no job, exact receipt and sender, wrong/unsent/expired/revoked role, reject/replay, unchanged profile, one existing job, wrong city excluded, accepted manual adoption, safe waiting-job supersession, active conflict/missing asset warning, unchanged auto path, service-role ACL and disabled rollback. Focused Vitest 16/16, full Vitest 3035/4 skip plus auxiliary suites, repo/lint (0 errors, 5 prior warnings)/typecheck/build PASS. Production read-only preflight functions verified, no schema writes or external calls for this change.

## Edge runtime delivery caution

Actual telegramEventSupergroup v126 verify_jwt=false, existing secret webhook. Deployed bundle has 23 files; five differ from fresh main (index.ts, telegram-event-card.ts, telegram-city-publication-core.ts, cityPostersPublication.ts, legacy.ts). Related cinema/afisha/DEL000 work must not be changed by this task. Prepared isolated exact deployed-runtime patch changing only index hook and adding master001TelegramDecision.ts; all other 22 active files preserved. Whole-Edge Deno check with exact local npm dependency reports 33 existing diagnostics both deployed baseline and patched bundle, no new diagnostic; repository baseline and patch 34 unchanged; new handler separately Deno PASS. Do not claim whole Edge typecheck is green. At release, re-read exact current Edge bundle/version and apply this surgical patch only if compatible, compare non-target files, preserve verify_jwt flag and webhook, verify exact deployed code plus auth denial and callback capability before enabling. Do not overwrite another concurrent Edge release. Separate repository baseline parity task is out of scope.

## Gates

No TEST SQL execution, commit, push, PR, merge, production migration/Edge/VPS/Vercel update or activation yet. After explicit authorization perform isolated transactional TEST SQL with exact dependencies (rollback), commit one patch, exact CI, merge, apply PROD disabled, deploy surgical current runtime Edge and verified VPS/Vercel, activate only when all gates pass. No retrospective job/backfill, test Telegram messages or Meta posts. Rollback disable SOCIAL023, retain all evidence/queues and existing SOCIAL022 paths; Admin URL remains fallback for disabled/stale button.

TEST PostgreSQL (isolated transactional fixture, 2026-12-29): PASS disabled gate, claim, exact receipt, role, replay, approval, adoption, missing asset, reject, expiry, ACL, no posting and rollback; schema_removed=true. No shared tables changed.

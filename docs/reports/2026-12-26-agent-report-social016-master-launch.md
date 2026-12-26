---
title: SOCIAL016 — durable owner-authorized first master promotion
owner: Automation Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-26
next_review: 2026-12-27
---
# Agent Report
## Task
Connect the existing master cabinet publication to SOCIAL000 / existing Meta relay via an explicit owner opt-in. The regular publish action remains independent; no second publish button, no direct client n8n request, no additional cron or placement endpoint.
## Files inspected
GitHub main fad58c9; existing publication save and identity-scoped Supabase client, owner transfer/onboarding claims, public photo and profession artwork, SOCIAL008 source RPC and relay; owner-designated Master Roadmap and WORKFLOW MASTERS 001.
## Findings
Public cabinet is not itself consent to publish advertisements externally. The current real massage cabinet is platform-managed and has neither verified owner handoff nor approved public photo. The current massage service registry references a missing 9:16 artwork; the available generic manicure/barber share + story pairs are pinned. Synthetic profiles are excluded. Exact known Czech/Russian massage labels can supply missing locale variants using a deterministic source-backed mapping without altering the source profile.
## Changes made
- Existing cabinet page gets one optional checkbox and service/media selector. On checking consent, a scoped trusted-owner RPC durably stores the exact source facts before the existing normal publish action. Opt-in expires after seven days if a publication never materializes.
- Existing scheduled relay enrolls at most one intent only after the actual public profile/service, owner handoff, precise consent facts and selected media match. Campaign is one-time and expires after 14 days; exact timestamp is retained. No browser follow-up, no direct promotion from platform-managed cabinet.
- Existing worker crops the owner-approved source photo or pinned generic service pair to the existing exact JPEG paths, verifies bytes without upsert and CAS-completes the private source. SOCIAL000's existing master selector performs the Telegram review; four Meta placements still require its exact approval. No raw phone, private exact address or medical claims.
- Owner may revoke before or after source enrollment, and changed source invalidates the verified campaign. Existing feed cleanup applies; already published Stories obey natural 24-hour expiration (no claim of early provider deletion).
- Private intent table has RLS and no direct grants to application or worker roles; owner RPCs enforce trusted actor, ownership, approved transfer/claim and exact facts. Service-role enrollment/complete RPCs cannot grant consent. No rows seeded.
## Checks
Local SQL fixture PGlite 0.6.4: 9/9 PASS, including role denial, pre-publish intent durability, mismatch guard, one enrollment after persisted publish, exact two-source gate, six translations, source change and revocation.
Targeted Vitest 44/44 PASS; local full repository checks: repo:check, lint, typecheck, build, test, diff check PASS; Vitest 512 files passed / 2 skipped, 2700 tests passed / 4 skipped. Existing nonblocking lint warnings only. GitHub exact-head CI and real owner live E2E not run.
## Risks
The scheduler cadence is existing 15 minutes plus existing Social Publisher discovery (up to five minutes); no new scheduler. Current massage static story asset is absent, so either complete an owner-approved generic source pair in the existing master artwork workflow or use the owner's explicit public photo. Unknown untranslated service names require the existing cabinet translation editor. A fabricated handoff, gallery rights approval or consentless advertisement is not permitted.
## Not touched
Production database, GitHub commits/push/PR, Vercel, n8n runtime, actual master data, ownership states, assets, other master work. Commit: not created.
## Next step
Obtain scoped approval, rebase patch on fresh main, exact-head CI, authorized SQL migration and one existing-target production release; run one actual opted-in real master end-to-end after ownership and source evidence. Do not manufacture a test campaign in production.

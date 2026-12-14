---
title: INT012.01.03 DEV release gate CI evidence
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Verify isolated approval gate CI and record evidence.
## Files inspected
Exact implementation dad84650cdaa16b3dd2ca019f2b4003b5ed1004d, CI 49227179956, job 151442270256 and original logs.
## Findings
17/17 CI steps SUCCESS; manifest 24/24, gate 30/30, build 49/49 (103 tests, zero failures). Both trigger paths require same evidence. Eight independent workers: one ACQUIRED, seven BUSY, asserted by passing test. Replay persists across reopening SQLite; wrong ownership denied. Typecheck, lint, build and HTTP readback PASS. 400 files, digest c4732d3c5e99e95d88826a4bf9e7c36461f1e202f4c4d2dfb9cd0d18d6e00318, five HTTP negative cases PASS. Evidence https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/49227179956
## Changes made
Docs-only consolidation; no fixes required by CI. Expert estimate INT012.01.03 75%, INT012.01 35%, INT012 45%, INT000 50.4% (605/12).
## Checks
Original implementation SHA CI PASS. Report only; no new code tests.
## Risks
Synthetic trusted evidence, local SQLite lock, no authenticated approval or live CI evidence adapter, no distributed lock, no dispatch-time revalidation. Full repository suite not run. Existing production manual CI bypass remains open. Production gate not mounted.
## Not touched
main, production workflows, deployment, VPS, Supabase, Vercel, n8n, Sites, Telegram.
## Next step
DEV authenticated evidence adapter and transactional revalidation contract before any production integration.

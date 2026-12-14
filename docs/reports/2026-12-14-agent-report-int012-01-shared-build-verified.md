---
title: INT012.01.04 shared build CI verification
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Verify corrected shared build at exact SHA d3d5ae73935ca24c3cdbd1da795aa2c8f19242b6.
## Findings
CI 49229224319 job 151448940582 SUCCESS 21/21 steps. Manifest 24/24, gate 30/30, evidence 17/17, cache 12/12, launch context 9/9, build 49/49 (141 tests, zero failures). Typecheck, lint (0 errors, 3 no-console warnings), build PASS. HTTP readback 400 files, five negative scenarios PASS, digest 92371c944fda7a531e0295759069d8134d24a017bb9146b927e4dbbf74a58bc4. SHARED_BUILD_HTTP PASS same HTML, release ID, SHA, worker namespace, PWA scope. Source https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/49229224319
## Changes made
Documentation-only consolidation. Cache fixture correction verified; no further CI errors.
## Checks
Original implementation exact SHA CI PASS. Report only; no new code tests.
## Risks
VM worker tests and loopback HTTP user agents do not prove browser lifecycle or native Telegram WebView. BotFather actual URL, real hosting headers and auth E2E pending. Original production worker unchanged; offline assets unavailable in DEV policy. Full repository suite not run. pnpm/action-setup Node 20 deprecation warning also observed.
## Not touched
main, production workflows, deployments, VPS, Supabase, Vercel, n8n, Sites, Telegram.
## Next step
Isolated browser lifecycle and actual Mini App URL read-only verification. Expert estimate INT012.01.04 70%, INT012.01 45%, INT012 55%, INT000 51.25% (615/12).

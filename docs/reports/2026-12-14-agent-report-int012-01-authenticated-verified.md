---
title: INT012.01.03 authenticated evidence CI verification
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Verify exact DEV SHA fdb94c9bf6fc48367cd1d4de0de43ae318984e46 and consolidate evidence.
## Findings
CI 49228190410, job 151445531665, SUCCESS 18/18 steps. Manifest 24/24, gate 30/30, authenticated evidence 17/17, build regression 49/49 (120 tests, zero failures). Ed25519 valid signature and altered/unknown reviewer rejected; head moved and expired approval denied at simulated dispatch; replay denied. Eight-worker atomic lock test PASS. HTTP readback 400 files, five negative scenarios PASS, digest e2b362668bca578b786c76243b755b3c043885af5a8bbd88c5e7ed8e81945020. Source https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/49228190410
## Changes made
Documentation-only consolidation. No CI fixes required.
## Checks
Original implementation exact SHA CI PASS; docs-only report no new code tests.
## Risks
Mock GitHub HTTP responses and synthetic reviewer keys; actual live authenticated API, reviewer enrollment/revocation, requester authentication, artifact provenance and distributed transaction not verified. The artifact digest in collect is a signed reviewer assertion, not independent GitHub attestation. Approval status is not independently queried. External changes after snapshot remain possible. Existing production manual CI bypass remains open. Full repository suite not run.
## Not touched
main, production workflows, deployments, VPS, Supabase, Vercel, n8n, Sites, Telegram.
## Next step
Read-only live GitHub evidence validation and authoritative approval/provenance design; no production activation. Expert estimate INT012.01.03 80%, INT012.01 40%, INT012 50%, INT000 50.8% (610/12).

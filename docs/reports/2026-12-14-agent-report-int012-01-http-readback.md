---
title: INT012.01.02 independent DEV HTTP artifact readback
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Verify actual generated DEV artifact via independent HTTP readback.
## Files inspected
Release manifest module, DEV build script and isolated regression workflow at ab793848788d420b0938b198be04cf0623afea2f.
## Findings
Prior CI 49224930699 SUCCESS, 24/24 release and 49/49 build tests. Artifact generated but HTTP bytes not read back independently.
## Changes made
New loopback-only readback script enumerates regular artifact files independently, reads version.json and all artifact bytes over HTTP, recomputes canonical SHA-256 from response bytes against build-step evidence, requires no-store, exact SHA, and checks manifest drift, cacheable metadata, redirect, missing asset and altered asset. Test server exposes only inventory paths and never contacts PROD. Negative cases change responses, not files.
## Checks
New CI pending at commit time. No production tests or changes. Test server headers do not prove actual production hosting headers. Fixture API/MCP compatibility inputs unchanged.
## Risks
Local HTTP server is an isolated fixture, not Vercel/VPS/Sites/Telegram runtime. Inventory obtained locally, not a remote discovery or signed attestation protocol. Full repository suite not configured in isolated workflow.
## Not touched
main, PROD workflow, deployment, Supabase, VPS, n8n, bot configuration, credentials.
## Next step
Verify exact CI and document results; then isolated release approval gate.

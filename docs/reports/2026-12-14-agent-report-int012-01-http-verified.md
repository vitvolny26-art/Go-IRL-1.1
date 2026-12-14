---
title: INT012.01.02 independent DEV HTTP artifact verification
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Close the isolated DEV milestone for Release Manifest and Runtime Version Probes.
## Files inspected
CI 49225393175, job 151436453502, exact tested SHA ec561d919c38eeb0e87f32d5c7aec2250f9459d5, workflow steps and original job logs.
## Findings
CI SUCCESS, 16/16 steps. Release regression 24/24 (0 failures), build regression 49/49. Typecheck, Lint, Build, DEV artifact generation, independent HTTP artifact readback PASS. Release dev-49225393175, website, development, built_at 2026-12-14T06:14:55.047Z. HTTP_ARTIFACT_READBACK PASS files=400 sha256=077596105c557cfd56519ac7cb1ff598364362f327ae8db47e41ab387cdd4e8f. Digest equals build manifest; version.json separately read and compared, excluded from digest. Five negative scenarios PASS: manifest drift, cache header, redirect, missing asset, artifact tamper. Final normal probe MATCH. Evidence https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/49225393175
## Changes made
Documentation-only consolidation. DEV milestone INT012.01.02 VERIFIED within isolated scope. INT012.01 estimated 30% (was 25%), INT012 40% (was 35%), INT000 50.0% (600/12). Other stages unchanged.
## Checks
Original exact implementation SHA CI PASS. This report is docs-only, no new code tests required.
## Risks
Local loopback fixture, not real platform runtime. Headers verified for fixture server only. API/MCP v1 and schema 0..0 are fixture inputs. Full repository suite not run. Remote adapters, registry, release approval gate and watchdog pending. No claim of production readiness.
## Not touched
main, PROD workflow, deployment, Supabase, VPS, n8n, bot configuration, credentials.
## Next step
INT012.01.03 isolated exact-SHA release approval gate; no changes to active production workflow.

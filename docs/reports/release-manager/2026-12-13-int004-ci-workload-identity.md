---
title: INT004 DEV MCP CI workload identity
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-14
---

# INT004 DEV MCP CI workload identity

## Task

Prepare a patch against exact base `228f88b88e5c708596e749c5b77916f68f8b1476`. No new commit, push, merge or deployment. Candidate deploy target, only if separately approved: one Vercel DEV Preview from `dev/int002-mcp-reconcile`.

## Files inspected

Exact HEAD workflow, DEV Preview OAuth router, catalog handler and effective Supabase configuration guards; GitHub Actions OIDC reference and issuer metadata; MCP Python SDK 1.23.0 transport.

## Findings

The real private client passed 8/8 read calls after restoring TEST catalog readers, but CI run 49114334138 did not start authenticated SDK calls because the short-lived user access token was not available. The read paths returned valid empty lists for unpopulated TEST sections; that is not populated-data parity.

## Changes made

Only pushes to the named DEV branch trigger the CI workflow. Its first probe still expects 401 anonymously. The authenticated SDK obtains a fresh GitHub-hosted-runner OIDC assertion whose audience identifies the exact Preview MCP URL. On the server, the marked workload request must match the GitHub issuer, RS256 signature, signed repository and owner IDs, subject, workflow, branch, pushed commit and deployment commit, audience and time window. The handler also requires the existing DEV Preview gate and effective publishable TEST catalog settings. It supplies no end-user identity, sets no browser session, has no write tools, and forwards neither credential nor cookie into the catalog handler. The existing Google/ChatGPT flow is unchanged. No token mint endpoint or long-lived secret is added.

The SDK asserts the tool registry and response shapes for all eight calls. Empty sections remain valid; separate non-empty fixtures are not part of this CI patch.

## Checks

Local repository hygiene, lint (3 warnings, no errors), full TypeScript, build, and the full test suite passed during preparation. Final targeted lint, API TypeScript and the four focused suites passed (50 tests passed, 1 pre-existing skip). Workflow YAML and the three embedded Python scripts parsed; current remote OIDC run is NOT RUN because this is an unpublished patch.

## Risks

First remote run must confirm actual GitHub issuer claims, matching Preview deployment metadata and Vercel system variables. Keep the existing browser OAuth check separate. The short-lived CI assertion can be reused by its runner for the several reads in the same smoke run, not by a different deployment. Rollback: revert the candidate code on the DEV branch after a separate approval; no database or production rollback is required.

## Not touched

No changes to GitHub refs, variables or secrets; no Vercel or Supabase writes; no Production, DNS, plugin, Google login or test data changes.

## Next step

After explicit release approval, run one automatic exact-head DEV Preview and verify its live anonymous 401 and SDK 8/8 on the GitHub runner. Do not mark the gate green before that run.

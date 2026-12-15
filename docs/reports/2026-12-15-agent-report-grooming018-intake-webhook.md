---
title: GROOMING018 master intake webhook recovery
owner: AI Fixer
status: Ready for review
source_of_truth: false
last_review: 2026-12-15
next_review: 2026-12-16
---

# GROOMING018 master intake webhook recovery

## Task
Restore read-only master request selection in the production admin panel. Base: GitHub `main` at `e93fecd`. The issue was originally diagnosed against `0f8aef8`. Merge target: GitHub main. Deploy target: none.

## Files inspected
`api/admin/session.ts`, `api/_shared/beauty-master-requests.ts`, `api/_shared/beauty-master-requests.test.ts`, `n8n/workflows/grooming018-beauty-master-requests.json`, live n8n workflow settings/trigger.

## Findings
- The admin session succeeds but the upstream request-list call fails.
- The approved earlier activation was rolled back after the configured UUID-prefixed path returned HTTP 404 on both n8n hosts. Execution-data retention stays off on the existing inactive workflow.
- In the actual Brave n8n editor, the Webhook node's **Production URL** is a static path on `n8n.go-irl.fun` without a UUID prefix. Connector-generated URLs disagreed. Upstream n8n source independently defines the node as a full path.
- Source: https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/Webhook/description.ts

## Changes made
Set the server bridge URL to the address shown by the n8n editor. Pin the POST path and disabled execution-data retention in regression tests. Bring only the exported workflow's retention settings into parity; leave its graph, UID and inactive default unchanged. Disable automatic Vercel Preview only for the task branch; main and other branch behaviour are unchanged.

## Checks
On exact base `e93fecd`: repo hygiene, lint (0 errors, 3 existing warnings), TypeScript, build, full `pnpm run test` and `git diff --check` passed. The main Vitest suite: 2,389 passed, 4 skipped by configuration. Staff OS, both Kino orchestration/boundary checks, read-only execution and the owner-approval script also passed. The full local run used the documented local font setting. Production E2E is not yet verified.

## Risks
A displayed URL is not proof of active registration. Start with one signed-out POST on the exact editor URL after a separately approved activation. Continue only on denial before Sheets access. Confirm the list in the existing superadmin session; do not approve or alter requests. If the read-only workflow fails, unpublish only that workflow and retain no-execution-data settings.

## Not touched
The scope of this patch excludes merge, Vercel release and n8n activation. No changes to the pilot, master records, permissions, credentials, CRM, or any other workflow.

## Next step
Verify exact-head CI on the Ready PR. Merge, Vercel Production, and n8n activation are separately authorized operations. Confirm the canonical route rejects unauthenticated access and the deployed admin panel loads the list before closing runtime acceptance.

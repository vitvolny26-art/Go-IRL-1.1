---
title: INT004 accountRequest parity candidate
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-26
---

# INT004 accountRequest parity candidate

## Task

Reconcile GitHub with the safeguards observed in production Edge v28. Base: 521fd06.

## Files inspected

- `supabase/functions/accountRequest/index.ts`, exact main and deployed v28
- `supabase/functions/_shared/deletedProviderIdentity.ts`, identical in main and Edge
- `.github/workflows/ci.yml` and `vercel.json`

## Findings

Main lacks the expected-profile check and the guarded Sites-only branch. The existing JSON array cleanup argument already matches v28 and remains untouched.

## Changes made

Restore the two guards and preserve the normal export and deletion flow. The Sites branch is default-off and takes its exact identity binding from deployment settings rather than hardcoded private identifiers. Add 14 offline handler regressions and suppress Vercel Preview for this branch only. No merge or deployment is part of this request.

## Checks

- 14/14 focused Node tests passed using a mocked data client and synthetic identities.
- Patch applied to the exact GitHub main base. Full repository checks are tracked on this PR.

## Risks

This is not a byte-for-byte copy of the live Edge bundle. Before any separately authorized Edge release, decide if the retired-profile pilot remains disabled. Do not repurpose it for either existing owner profile. If intentionally retained, verify the exact approved profile/subject settings through the deployment environment, not through GitHub or logs. Verify exact deployed version and use only nondestructive live checks.

## Not touched

No SQL, data, actual accounts, settings, secrets, domains or production deployment.

## Next step

Wait for exact-head CI and separate merge authorization (main may trigger production website delivery). Treat any Edge deployment as a separate decision.

---
title: INT012.01.03 VPS exact-SHA CI and approval gate
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-16
next_review: 2026-12-17
---
# Agent Report

## Task
Prepare isolated DEV patch against main d59cbe8e9c9ab25e7d980a26ea7fd84812c903d3. Commit not created. Merge target GitHub main (not executed); deployment target none.

## Files inspected
.github/workflows/vps-deploy.yml, vps-deploy-command.yml, ci.yml, verification-command.yml, package.json; existing release architecture and handoff.

## Findings
The deployed workflow definition allows manual dispatch to skip the push-only CI wait. Existing owner-command preflight does not protect direct manual dispatch. Previous concurrency cancels running work. A production environment name is not proof of configured reviewers.

## Changes made
- Make push verification-only (intentional policy change requiring review before merge); manual requires exact SHA plus fresh issue 1115 owner/owner-authorized connector approval comment.
- Hosted job validates main ref, exact SHA, event, latest exact-main push CI (no completed-only filter), comment identity/body/age/no edit, current dispatch metadata and replay; fail closed on missing/incomplete evidence or HTTP failure. Deploy job requires successful gate and workflow_dispatch; production environment retained.
- Enforce shared workflow concurrency with cancel-in-progress false; reject reruns; repeat gate after environment approval and directly before publish. Existing read-only GitHub token permissions only, plus issues: read. Command bridge forwards approval comment ID only to VPS workflow; worker input unchanged.
- New dependency-free Node module and 42 regression cases integrated in package.json test; no third-party install. API calls are GET only. Untrusted inputs not interpolated into shell commands.

## Checks
Node v24.24.0: 42/42 fixture tests PASS, YAML structure 9/9 PASS, syntax and patch whitespace PASS. Tests model CI identity/freshness of latest attempt, approvals, replay and competing run eligibility, API failure, branch movement; they do not prove GitHub's actual concurrency scheduling or API visibility. Full repository lint/typecheck/build/test and GitHub runner not executed (partial local checkout, dependencies absent); no claim of remote CI PASS.

## Risks
Production workflow remains unchanged until reviewed and explicitly merged. Automatic VPS publish on push intentionally disabled in proposed patch; owner command or explicit fresh owner approval required instead. Environment reviewer policy is not verified; direct owner/comment-based approval is independent of CI but not two-person approval. GitHub workflow-level serialization is not a distributed lock across other worker deployment workflows; queued runs may be replaced by GitHub. Run-history API visibility and replay prevention on live GitHub require isolated validation. A check-to-publish race remains; atomic server-side enforcement and independent VPS origin health are separate outstanding risks. Fails closed for incomplete history, reruns, expired approvals and moved main. No production transport was invoked.

## Not touched
No remote commit, push, PR, merge, CI dispatch, actual rollback, deployment, SQL, VPS changes, secret changes, or workflow activation.

## Next step
Review behavior change, verify patch in isolated CI after authorization; require actual environment protection and atomic server-side exact artifact gate before PROD.

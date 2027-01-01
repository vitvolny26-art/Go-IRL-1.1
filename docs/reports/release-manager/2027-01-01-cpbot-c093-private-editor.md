# CPBot000 C093 — private editor and materializer release candidate

- Date: 2027-01-01; status: Review; source_of_truth: false.
- Base: `14d1ff75511e76b1ca511646bbc959adcb717f6d` (main).
- Scope: isolated release branch and Ready PR/CI only; merge, deploy, PROD SQL, activation and live provider sends prohibited.
- Existing inactive drafts: CPBot `f9bce451`, voice `071f1c67`, router `a16d2b89`. No workflow mutation in C093.

## Changes

The existing materializer reserves the canonical event/occurrence privately, with idempotent identity locking and readback. The editor port is disabled by default; direct mutation functions are not exposed to the writer. Private delivery claims bind the exact current revision, owner, bot, manifest and media byte hashes; uncertain sends are held rather than retried. The editor accepts an exact verified receipt; reviewed staging uses existing authority, renderer and manifest validation, without publication. The JavaScript adapter separates injected transport from deterministic validation and preserves legacy callback routing. Public providers and new credentials are not invoked by these tests.

## Evidence and remaining gates

- Prior C091: execution 86821, 47/47 checks (26 real SQL calls).
- Prior C092: execution 86859, 15/15 checks (4 real SQL calls), stable hidden reservation and clean rollback; media rights remain unverified.
- C093 isolated local SQL harness: 21/21 checks, including gate/ACL, idempotency, exact source, duplicate and forged receipt denial, private visual decision and missing-rights hold. It is not a hosted TEST or production execution.
- C093 targeted Vitest: 7/7 checks; local full Vitest 3379 passed, 4 skipped; build cinema suite 49/49; all local package test commands, repository hygiene, lint (0 errors), typecheck, build and changed-file whitespace checks passed. Rebuild smoke checks scoped SQL ACLs. Remote full CI is the exact-head release gate.
- Actual authenticated POST transport, byte delivery receipts and rights/positive stage under hosted TEST remain unverified. No real private or public publication is authorized by this PR. No live credentials or root access used.

## Rollback

Before merge no runtime change exists. Close the PR to abandon it. Any later deployment, scoped ACL/config change, actual pilot, or rollback migration is a separately approved operation; existing protected stage/legacy graph and pending approvals must be preserved.

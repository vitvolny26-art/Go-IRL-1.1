---
title: CPBot000 C07.7 official-reference authority gate
owner: Automation Engineer
status: Draft
source_of_truth: false
last_review: 2027-01-01
next_review: 2027-01-02
---

# Agent Report

## Task
Prepare the final CPBot cutover protection. Merge target: GitHub main; deploy target: none. Base: 523669a.

## Files inspected
Existing CPBot live authority migration, the shared Meta relay, the official-reference Renderer contract and the existing approval and publication paths.

## Findings
The prior validator accepted self-declared rights and lacked an exact privileged official-reference receipt binding. Two legacy approvals are pending. Media reuse for the selected concert remains private pending verified adaptation and publication rights.

## Changes made
Replace only the existing validate_manifest function with a fail-closed protected event authority, exact revision and renderer digest, channel rights, official source, independent storage readback, centered full-bleed visual checks, shared asset byte bindings and early canonical link validation. Add a repository migration-contract test.

## Checks
- Disposable PostgreSQL: 88/88 PASS; private source asset hashes, synthetic rights and provider receipts.
- Local JS pre-stage checks: 12/12 PASS.
- Local migration contract Vitest: 4/4 PASS.
- n8n official-reference child/parent executions 84741, 84775, 84776: verified private inputs, no external publication.
- Full repository CI: must be verified on exact PR head before merge. No live migration applied.

## Risks
The generic live Renderer handoff, trusted rights evidence, immutable public asset readback, scoped credentials and legacy approval transfer remain cutover gates. Mock receipts are not production receipts.

## Not touched
Production, bot activation, provider calls, existing approvals, SQL privileges, existing queue and publisher workflows. No paid generation.

## Next step
Verify exact PR CI; separately approve merge and migration, then complete the live Renderer authority and controlled cutover while keeping publication disabled.

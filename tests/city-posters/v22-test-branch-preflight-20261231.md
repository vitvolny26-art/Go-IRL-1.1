# City Posters Queue v2.2 — exact TEST branch preflight (2026-12-31)

Baseline: e9754bceb4438197cbb446d7670ab37ea2406438
Supabase TEST: fgajrdwtpvmhgnxhwjqs

## Read-only checks performed
- n8n workflow `T0Qff0kk6L8pE4IE`, inactive, has separate `TEST Queue — Manual` branch with five nodes: Manual, Read, Check read, Stale RPC, Assert.
- Read URL and Stale RPC URL target only `fgajrdwtpvmhgnxhwjqs.supabase.co`.
- Both HTTP nodes specify `authentication=predefinedCredentialType` and `nodeCredentialType=supabaseApi`; workflow details do not disclose a concrete credential ID binding. The accessible credential inventory contains `GO IRL Supabase TEST — Kino000`, but that does not prove these nodes use it.
- TEST queue fixture `audit-cas-20261230-independent-01` exists with exactly one row, `state_version=2`, `snapshot_revision=rA`, matching the Check read predicate.
- Stale RPC uses expected version 1 and revision r0, so the branch is designed to assert stale rejection, not full prepare/finish_publish E2E.
- Workflow also has production-targeted HTTP nodes on other branches; execute_workflow manual does not expose a trigger-node selector. test_workflow can select a trigger but pins external HTTP requests, so its result is not a live RPC E2E.
- Supabase execute_sql has no persistent session handle. No two independently controlled PostgreSQL sessions were established.

## Gates
- Real n8n TEST-only stale-RPC branch execution: NOT RUN (credential binding and trigger isolation unproven).
- Real n8n v2.2 prepare/publish E2E: NOT RUN (no isolated route).
- Real parallel two-transaction CAS: NOT RUN (no two persistent connections).
- Production changes: NONE. External publications: NONE. New paid resources: NONE.

## Minimum unblock
- Inspect and explicitly bind the two TEST Queue HTTP nodes to a verified TEST-only supabaseApi credential; ensure execution can start at `TEST Queue — Manual` without traversing other triggers or branches.
- For parallel CAS, use two persistent TEST PostgreSQL connections (same project, separate backend PIDs) via existing free infrastructure and secret storage, then barrier-sync simultaneous transactions and record both outcomes.
- Do not call pinned HTTP tests live integration tests.

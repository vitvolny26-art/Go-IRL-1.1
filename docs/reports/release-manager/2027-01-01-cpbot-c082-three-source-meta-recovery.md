---
title: CPBot000 C08.2 release candidate — three sources and independent Meta recovery
owner: Release Manager
status: Review
source_of_truth: false
last_review: 2027-01-01
next_review: 2027-01-02
---
# Task
One bounded release candidate on main bf4ad4f4df51ae847ef6fc3624b763d07f0451cd. Owner approved commit/push/Ready PR/CI/closed TEST only. No merge, production deployment, publication, or activation.

## Files inspected / findings
C08.0 Meta recovery and C08.1 renderer reference contract are reconciled. Site 1200x900, Telegram 1080x1080, Meta feed 1080x1350 (central crop of square), stories 1080x1920. One manifest binds three source compositions and four derivatives across six channels. An unknown Meta placement must not block independent healthy placements. The renderer private TEST and replay succeeded (n8n 85055/85056 and 85063/85064; exact source crop and replay without duplicate writes). Private event sample does not have verified publication rights.

## Changes made
- Meta relay independent recovery and regression test.
- CPBot live manifest authority migration and orchestration contract; Telegram Edge transport square dimensions and fixture tests.
- Exact prepared patch SHA256 751c5969bebef1d4bdf0dd720a85de54203ff9a46ab885f6a9d497c9c283f99c.
- No changes applied to Production, no real sends, no billing.

## Checks
- Local repo:check PASS; lint PASS (8 pre-existing warnings, 0 errors); typecheck PASS; build PASS; pnpm test PASS (3372 Vitest passed, 4 skipped; additional node suites green); git diff --check PASS.
- Previous isolated PostgreSQL 97/97, Edge transport 39/39, orchestration 8/8. No live provider receipts asserted.
- Exact-head GitHub CI and hosted isolated TEST acceptance yet to be observed. Existing TEST has C02/C03 tables and lacks cpbot_live authority, so do not overwrite concurrent test tables.
- Bounded SOCIAL000 candidate remains inactive/not published.

## Risks and rollback
Do not activate or merge until exact-head CI and closed six-channel TEST pass, rights/public storage confirmed and owner separately approves cutover. Before merge, revert/close branch PR only; no PROD migration or runtime changes to roll back. Preserve existing workflows and isolate prior TEST tables.

## Evidence ledger
| Claim | Evidence | Scope |
|---|---|---|
| One combined patch | DRIVE:1Zow_dsbwbGZsfQfS9OEFbxaUKvR6pGkP | C08.0/C08.1 code |
| Private rendering/reuse | RUNTIME:85055, RUNTIME:85056, RUNTIME:85063, RUNTIME:85064 | private test only |
| Bounded candidate | DRIVE:1lR0I3VQDXED-SLk_IMWXwb4D_SMVxJou | SOCIAL000 graph, not published |
| SQL checks | DRIVE:1P-GHGTp4EF9JRex7SKgwtg7CM7MRMVNM | 97 isolated checks |

## Next step
Ready PR -> CI exact head -> closed TEST acceptance. Production remains HOLD.

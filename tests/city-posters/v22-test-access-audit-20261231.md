# City Posters Queue v2.2 — TEST access audit (2026-12-31)

Baseline commit: a8bcd54faad67ddf5c60e1c6afcfb7f0da3d4404
Supabase TEST: fgajrdwtpvmhgnxhwjqs
No production changes or external publication.

## Confirmed observations
- n8n GO IRL connector responded to list_credentials, search_workflows and get_workflow_details.
- Existing n8n credential named `GO IRL Supabase TEST — Kino000` has type `supabaseApi`. The connector does not reveal its secret and this does not establish PostgreSQL session access.
- In inactive `City Posters Bot` workflow `T0Qff0kk6L8pE4IE`, disconnected branch `TEST Queue — Manual → TEST Queue — Read → TEST Queue — Check read → TEST Queue — Stale RPC → TEST Queue — Assert` uses `https://fgajrdwtpvmhgnxhwjqs.supabase.co/rest/v1/...` for queue read and `city_posters_queue_advance` stale RPC.
- Other nodes in that workflow use `https://tygfsvjkznypilfyyvdc.supabase.co`; the whole workflow is not TEST-only.
- The separate inactive `City Posters — Audit 012 isolated fixture TEST` workflow `wYsD9L90OnBR0WpW` tests sports ingestion, not queue v2.2, and includes HTTP Request and Data Table writes.
- Local runtime: Node.js available, psql absent, no DATABASE_URL / PGHOST / PGPASSWORD / SUPABASE_DB_URL environment variable.
- Supabase execute_sql provides SQL statements but no persistent session handle.

## Tests not performed
- Real parallel two-transaction CAS: NOT RUN. No two controlled independent PostgreSQL sessions. Sequential CAS is not proof of concurrency.
- Live n8n queue v2.2 E2E: NOT RUN. No verified isolated end-to-end route with TEST-only credentials and no external side effects.
- n8n stale-RPC branch: NOT RUN. Its credential target and safe execution path have not been verified end-to-end.

## Minimal unblock
1. Bind and verify a credential scoped to Supabase TEST only on a separately reachable, isolated TEST branch; audit every reachable node and disable all publication/network side effects.
2. Provide two independent persistent PostgreSQL connections to `db.fgajrdwtpvmhgnxhwjqs.supabase.co` using secret management, not chat. Use a barrier to prove simultaneous open transactions and capture backend PIDs, CAS results, and post-rollback invariants.
3. Execute the isolated TEST-only n8n path, record workflow ID/execution ID/status, and save redacted results here.

No simulated execution has been labeled a live integration test.

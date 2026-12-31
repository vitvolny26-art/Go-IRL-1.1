# City Posters Queue v2.2 — credential and VPS session gate (2026-12-31)

Baseline: 48fca73e0e130c0568cd7520584bd5fbcbb36062
Scope: Supabase TEST fgajrdwtpvmhgnxhwjqs only; no publication; no production changes; no paid resources.

## Inspected
1. Read n8n City Posters Bot `T0Qff0kk6L8pE4IE` version history; latest saved version `ef3581d6-9b35-4f55-b820-2aff7ec36513` at `2026-12-30T23:04:27.535Z`.
2. Retrieved latest saved workflow version and inspected nodes `TEST Queue — Read` and `TEST Queue — Stale RPC`. Neither returned node object exposes a `credentials` field or credential ID. The currently retrieved workflow also omits concrete credential bindings; only `nodeCredentialType=supabaseApi` appears in HTTP node parameters.
3. n8n credential inventory contains `GO IRL Supabase TEST — Kino000` (type `supabaseApi`) and `Go IRL VPS Runner SSH` (type `sshPrivateKey`). Their presence does not establish which credential the TEST Queue HTTP nodes use or grant an interactive SSH terminal.
4. Available connector inventory exposes no SSH terminal or persistent PostgreSQL session action. No pre-existing accessible VPS session handle was available. Creating a workflow or a paid Vercel sandbox was excluded.

## Result
- Credential ID binding for both TEST Queue HTTP nodes: UNVERIFIED.
- Safe execution exclusively from TEST Queue — Manual: UNVERIFIED; no live n8n execution was initiated.
- Two independent persistent PostgreSQL sessions to TEST: UNAVAILABLE; no concurrent CAS executed.
- Real queue v2.2 n8n E2E: NOT RUN.
- Execution IDs: none (no execution initiated).
- No secret values accessed or printed. No production changes, external publication, or resource creation.

## Minimum unblock
1. In the existing n8n editor, inspect the credential selector on both TEST Queue HTTP nodes, and bind an explicitly TEST-only credential (no secrets in chat). Confirm the credential's project URL is `fgajrdwtpvmhgnxhwjqs.supabase.co`.
2. Provide an existing safe manual execution path scoped to the TEST Queue — Manual trigger only, with no reachable production operations. A pinned HTTP test is not proof of a live RPC.
3. Provide two independent PostgreSQL sessions through existing VPS SSH infrastructure or existing approved local terminal, using secret storage, and record distinct `pg_backend_pid()` values and overlapping open transactions before claiming parallel CAS.

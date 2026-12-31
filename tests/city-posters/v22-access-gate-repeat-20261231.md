# City Posters Queue v2.2 — repeated access gate (2026-12-31)

Baseline: d5188e519c5f24ee261f656efe99927bf7747b0d
Supabase TEST: fgajrdwtpvmhgnxhwjqs

## Actual checks
- Local runtime: `command -v psql` and `command -v ssh` returned no path; no environment variable names matching PGHOST, DATABASE_URL, SUPABASE, SSH_AUTH_SOCK, PGPASSWORD; no local SSH directory contents available.
- n8n workflow `T0Qff0kk6L8pE4IE` retrieved; version `ef3581d6-9b35-4f55-b820-2aff7ec36513`, inactive.
- TEST Queue — Read and TEST Queue — Stale RPC use `authentication=predefinedCredentialType` and TEST URLs at `fgajrdwtpvmhgnxhwjqs.supabase.co`. Returned `credentials` object absent for both; credential IDs cannot be verified from this connector response.
- n8n list_credentials confirms `GO IRL Supabase TEST — Kino000` with ID `yXgPSyOCRc87fDmY`, but not its assignment to those nodes.
- execute_workflow exposes manual mode but no trigger-node selector; workflow triggerInfo lists Monday 12:00 schedule, not TEST Queue — Manual. test_workflow can select trigger but pins HTTP nodes, so cannot prove live RPC.
- Supabase TEST get_project: ACTIVE_HEALTHY.
- Tool inventory offers no preexisting interactive VPS SSH terminal or two persistent PostgreSQL sessions. No new paid sandbox created.

## Outcomes
- TEST credential existence: PASS.
- TEST credential binding: BLOCKED.
- Live TEST-only n8n execution: NOT RUN (unsafe to assume isolated trigger/credential).
- Concurrent CAS: NOT RUN (no persistent independent sessions).
- Execution IDs: NONE.
- No production modifications, publications, new workflows, or costs.

## Minimal action
Verify both HTTP node credential selectors in existing n8n editor, and provide a controlled execution path restricted to TEST Queue — Manual. Expose an existing approved VPS terminal or two persistent TEST PostgreSQL sessions through available tooling without posting secrets. Only then run concurrent CAS and live E2E.

# INT005 — Redis-free Postgres atomic backend, TEST only

Date: 2026-12-13
Branch: `dev/int005-redis-disabled-e2e`
Source HEAD: `b5b70c2501c24ed2e568a8fb36726210b8517a77`
Draft PR: https://github.com/vitvolny26-art/Go-IRL-1.1/pull/1649
TEST Supabase: `fgajrdwtpvmhgnxhwjqs`; PROD `tygfsvjkznypilfyyvdc` untouched.

## Implementation

- `private.int005_rate_counters`: primary key `(scope,window_start,identity_hash)`; RLS enabled; no policies.
- `public.int005_rate_limit_increment(text,text)`: DB-clock minute window, atomic INSERT ON CONFLICT UPDATE, server-side only; EXECUTE revoked from PUBLIC/anon/authenticated, granted to service_role.
- `private.int005_rate_limit_cleanup()`: privileged cleanup function defined but **not scheduled**.
- `api/_shared/int005-postgres-rate-limit.ts`: server-side Supabase RPC, SHA-256 IP identity, 60 MCP / 120 Catalog, 429 Retry-After, fail closed 503.
- `api/cinema.ts`: opt-in `INT005_RATE_LIMIT_BACKEND=postgres`; Redis-enabled behavior preserved.
- `api/_shared/int005-postgres-rate-limit.test.ts`: positive, threshold, failure and selection tests.
- DDL source: `docs/sql/INT005-test-atomic-rate-limit.sql`.

## Actual TEST DB evidence

- Supabase apply_migration `int005_atomic_rate_limit_test_only`: SUCCESS.
- Permission readback: service_role EXECUTE true; anon EXECUTE false; authenticated EXECUTE false; RLS true.
- First two increments on MCP identity: 1, 2.
- 121 increments on isolated Catalog identity: min 1, max 121, 1 count over threshold 120.
- Security advisor: `rls_enabled_no_policy` INFO for private table, intentionally no public policies; review with DBA before PROD.
- No concurrent multi-connection test yet; ON CONFLICT update is atomic by PostgreSQL design, but runtime concurrency E2E is not yet evidenced.

## Preview / CI limitations

- Vercel branch-scoped Preview flag `INT005_RATE_LIMIT_BACKEND=postgres` created, but no TEST service-role credential has been configured. Production service-role key MUST NOT be reused.
- Deployment `dpl_AnztrVgYT2XP7BTnUUXgDJ5TJooV` was created before the flag, and was QUEUED at latest observation; cannot attest active Postgres selection.
- A second deployment request returned Vercel HTTP 402 `api-deployments-free-per-day`, retry after 86400 seconds. No further deployment was performed.
- CI run `49166213121` was in progress at time of this evidence entry. Check exact-head conclusion before claiming PASS.
- Real HTTP E2E 429 and Retry-After on Postgres backend: NOT VERIFIED, blocked on TEST credential and Preview deployment quota.

## Security and release boundary

No Production changes, main merges, PROD secrets, production database writes or triggers. PR #1649 remains Draft. Do not mark INT005 fully verified until exact SHA CI, TEST credential isolation, Preview READY and HTTP threshold/security E2E all PASS.

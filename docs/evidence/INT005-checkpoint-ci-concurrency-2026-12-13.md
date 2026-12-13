# INT005 checkpoint — CI, canceled Preview, TEST-only credential boundary and concurrency

Date: 2026-12-13
Branch: `dev/int005-redis-disabled-e2e`
Code+docs HEAD verified: `511b30e2f3fefa624049f1ed0905d17a69c33cc9`
CI exact-head: `49166287573`, completed SUCCESS.
Earlier CI: `49166213121`, completed SUCCESS at `b5b70c2501c24ed2e568a8fb36726210b8517a77`.
Draft PR #1649 (do not merge): https://github.com/vitvolny26-art/Go-IRL-1.1/pull/1649

## Vercel deployment

`dpl_AnztrVgYT2XP7BTnUUXgDJ5TJooV` SHA `b5b70c2501c24ed2e568a8fb36726210b8517a77` is CANCELED, not READY.
No Postgres-enabled full E2E is verified. Further deployment creation was rejected by Vercel HTTP 402 `api-deployments-free-per-day`.
Branch-specific Preview env readback includes `INT005_RATE_LIMIT_BACKEND=postgres` and `INT005_DISTRIBUTED_RATE_LIMIT=0`. No TEST-only `INT005_RATE_LIMIT_SUPABASE_URL` or `INT005_RATE_LIMIT_SERVICE_ROLE_KEY` was found. Production Supabase secrets are not used.

## Supabase TEST database

Project `fgajrdwtpvmhgnxhwjqs` (GO IRL 1.1 TEST) only. Atomic RPC installed.
Permission evidence: `service_role` EXECUTE true; `anon` false; `authenticated` false; private table RLS true.
121 sequential increments: 1..121, one value above catalog limit 120.
16 simultaneous connector SQL requests against the same identity yielded values 1..15 in minute 21:30 UTC, and 1 in minute 21:31 UTC. Direct table readback verified two distinct minute windows with counts 15 and 1. All 16 increments were accounted for, without lost updates. This is **connector concurrency evidence**, not HTTP E2E nor an assertion that all requests shared one minute window.

## Next authorized DEV-only steps

1. Provision **TEST** Supabase service-role/secret key securely into Vercel Preview branch `dev/int005-redis-disabled-e2e` as `INT005_RATE_LIMIT_SERVICE_ROLE_KEY` (sensitive), and TEST URL as `INT005_RATE_LIMIT_SUPABASE_URL`. Never paste the secret into chat or GitHub.
2. Wait for Vercel deployment quota recovery, deploy exact HEAD to Preview, verify READY and effective branch env.
3. Run 61+ MCP and 121+ Catalog requests within a DB minute from a fixed trusted client identity, assert HTTP 429, Retry-After and zero unexpected 503, then test concurrent clients and negative security paths.
4. Keep PR #1649 Draft and Production unchanged until all acceptance checks pass.

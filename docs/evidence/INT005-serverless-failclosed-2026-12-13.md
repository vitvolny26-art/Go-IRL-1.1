# INT005 Redis-disabled Serverless containment — verified DEV evidence

Date: 2026-12-13
Branch: `dev/int005-redis-disabled-e2e`
Code SHA tested: `bf7a0f4c4fbd70fdd9a921c721604301b1948869`
Draft PR: https://github.com/vitvolny26-art/Go-IRL-1.1/pull/1649
CI run: https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/49165804702
CI conclusion: SUCCESS (Test, Typecheck, Lint, Build, Bundle budget).
Vercel deployment: `dpl_5tCuK7iScM5ijGQ8x3VX6zzqa8Zs`
Preview URL: https://go-irl-1-1-ogavhnnq0-vitvolny26-5251s-projects.vercel.app
Vercel state: READY; deployment Git SHA matched code SHA.

## Change

`api/_shared/int005-rate-limit.ts`: add `createServerlessSafeLimiter`.
When `INT005_DISTRIBUTED_RATE_LIMIT=1`, preserve distributed Redis behavior.
When disabled and `VERCEL=1`, return HTTP 503, `rate_limit_backend_required`, `Retry-After: 60`, `Cache-Control: no-store`.
Outside Vercel, retain bounded per-process local limiter for local-only tests.
`api/cinema.ts`: apply gate to public MCP and Catalog routes.
`api/_shared/int005-rate-limit.test.ts`: test cross-instance fail-closed selection, local-only 429, distributed mode preservation.

## Actual HTTP tests

Executed from SentinelX VPS `dedirock-715889855` with an ephemeral Python 3 runner, exit code 0.

| Request | HTTP | Body / Headers | Verdict |
|---|---|---|---|
| GET `/api/v1/events` without city_id | 400 | `missing_city_id` | PASS legacy |
| GET `/api/public/v1/cities?language=cs` | 503 | `rate_limit_backend_required`, Retry-After 60, no-store | PASS containment |
| POST `/mcp` tools/list | 503 | `rate_limit_backend_required`, Retry-After 60, no-store | PASS containment |

## Acceptance limitations

This patch **does not provide** a Redis-free distributed rate limit or successful MCP/Catalog reads. It prevents a public Serverless deployment from silently bypassing quota enforcement when no shared backend exists. Redis-disabled public availability is BLOCKED until a separately approved atomic shared backend (e.g. SQL RPC or edge rate limiting) is implemented and tested. This is intentional fail-closed behavior, not a passing 60/120 threshold E2E. No changes to PROD, main, Redis-enabled branch, DB, or triggers.

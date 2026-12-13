# INT005 Redis-disabled DEV Preview — independent VPS E2E evidence

Date (UTC): 2026-12-13
Runner: SentinelX host `dedirock-715889855`, ephemeral Python 3 script, no persistent host changes.
Deployed SHA: `3b182ce173cc5a8b5b268ead5c274e663b49c31c`
Deployment ID: `dpl_2YtL5hPrFCtxNBtSJVTRyjm2R7aF`
Preview: `https://go-irl-1-1-8wwir1l4b-vitvolny26-5251s-projects.vercel.app`
Branch: `dev/int005-redis-disabled-e2e`

## Configuration evidence

Vercel `get_deployment` returned `READY`, SHA matched, target `null` (Preview).
Branch-scoped `filter_project_envs` readback: only `INT005_DISTRIBUTED_RATE_LIMIT=0`.
Redis credentials are scoped to the separate `dev/int005-public-catalog-isolated` branch.
**Caveat:** global Preview environment variables also exist; branch-scoped filtering alone does not prove absence of any global Redis credentials. Source selects local limiter when flag is not `1`.

## Actual HTTP results

| Test | HTTP / observation | Verdict |
|---|---|---|
| GET /api/v1/events without city_id | 400, `missing_city_id` | PASS |
| GET /api/public/v1/cities?language=cs | 200, nonempty cities | PASS |
| POST /mcp tools/list | 200, exactly 8 expected tool names | PASS |
| POST /mcp malformed jsonrpc version | 400, JSON-RPC -32600 | PASS |
| POST /api/public/v1/cities | 405, method_not_allowed | PASS |
| GET /api/public/v1/cities?language=not-a-language | 400, invalid_parameters | PASS |
| 66 sequential POST /mcp ping | 66 × 200, 0 × 429 | FAIL: no observed threshold |
| 126 sequential GET /api/public/v1/cities | 126 × 200, 0 × 429 | FAIL: no observed threshold |
| Retry-After | absent because no 429 | NOT VERIFIED |
| HTTP 503 | none in the 192 threshold requests | PASS for availability only |

Observed script exit code: 0; the test harness printed results and did not itself assert a nonzero exit for the 429 failure. This evidence **must not** be interpreted as passing the rate-limit acceptance criterion.

## Diagnosis

Source `api/cinema.ts` uses `createLocalLimiter()` when `INT005_DISTRIBUTED_RATE_LIMIT !== "1"`; local state is held in a module-level Map. In a Vercel Serverless environment, separate instances may process sequential requests, so a single client's requests may not share one Map. The observed zero 429 responses is consistent with this limitation but does not prove a particular instance allocation. Distributed abuse protection is **not** verified in Redis-disabled mode.

## Security / operational bounds

Read-only GET and MCP tools/list/ping plus invalid input tests only. No production mutations, merges, DB writes, or triggers. The Redis-enabled source branch and its scoped credentials were not changed. Production deployment was not changed.

**Outcome: DEV Preview READY, basic API/MCP/negative tests PASS, Redis-disabled rate-limit E2E FAIL.**

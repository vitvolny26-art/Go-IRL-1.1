---
title: INT006 Public Catalog MCP candidate
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-26
---

# INT006 Public Catalog MCP candidate

## Task
Provide a separate, anonymous read-only MCP candidate reusing the existing catalog. Base: main 45508d8. This is not a publication.

## Files inspected
`api/cinema.ts`, `api/_shared/go-irl-mcp.ts`, `api/_shared/go-irl-mcp-quota.ts`, `api/_shared/unified-public-api.ts`, and `vercel.json`.

## Findings
The existing OAuth path is private. Catalog results already pass through the Unified Public API, whose production RPC calls use a Supabase publishable key. Olomouc is the accepted first-city scope. Empty results from other cities do not mean the MCP route is broken. The upstream activity preview announces its content-language fallback (Czech or Russian); accepting six input languages does not assert that every record has six translations.

## Changes made
Add `POST /mcp/public` through the existing cinema API function, before SPA fallback. Mount the same eight public catalog tools: cities, movies, screenings, events, search, services, activities, and offers. The transport forwards neither cookies nor Authorization to the catalog. The route is default-off unless `INT006_MCP_PUBLIC_ENABLED=1` and stays closed in Vercel Preview. Do not add the OAuth discovery/challenge from the private endpoint to this path.

Reuse the existing shared quota RPC through a constant anonymous pilot namespace, disjoint from private OAuth identities. This uses no client-supplied labels or source headers, and writes no private data. Its configured 60 requests/minute are aggregate across all public pilot callers; if exhausted the public path returns 429 and Retry-After. Redis, a new datastore, extra server function, and duplicate App were not created. The server-side quota credential remains separate from the public catalog credential.

## Checks
Record outcomes from the local candidate in the handoff. Coverage includes rewrite ordering, default-off/Preview, all eight tools with six input languages against fixture RPCs, an empty second city, origins, invalid/unknown operations, no credential propagation, public projections, different quota buckets, and fail-closed / 429 behavior. No live independent ChatGPT account or public-route production E2E is claimed.

## Risks
The existing aggregate quota is for controlled QA and initial pilot only; monitor enough headroom before App Directory publication. Do not use untrusted client IP headers as a substitute. Confirm CSP/gateway handling and verify the public path on the intended HTTPS hostname before asking an independent account to connect. Lack of data in a city must stay an empty result, not fabricated translation or invented records.

## Not touched
Private `/mcp`, OAuth verifier and refresh, all production flags, database schema, existing Supabase policies and records, n8n, hosted App configuration, and any publication.

## Next step
After authorized deploy approval, confirm public endpoint and private endpoint independently, then enable only the new production flag with quota observability and a quick off switch. Confirm actual ChatGPT initialize/discovery and eight tools from an independent account; disconnect/reconnect the anonymous App without creating an OAuth grant. Verify the private App still uses only its trusted OAuth endpoint, where refresh and revoke checks are separate. Prepare official submission without uploading until permission. The [OpenAI authentication guide](https://developers.openai.com/plugins/build/auth) permits anonymous catalog read tools; declare its public MCP server as auth type `none` using the [submission package guide](https://developers.openai.com/plugins/deploy/submission).

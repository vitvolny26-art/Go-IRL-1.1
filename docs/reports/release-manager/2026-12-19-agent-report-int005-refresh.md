---
title: INT005 owner-only MCP refresh and cleanup candidate
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-26
---

# INT005 owner-only OAuth renewal and cleanup

## Task

Keep the existing private catalog and owner-only scope; allow native OAuth renewal without extending the 300-second access token. Clean up expired private flow records in the existing Supabase.

## Files inspected

Production discovery and unauthorized initialize, Vercel variable metadata, Supabase INT005 RPC/RLS/grant counts and existing scheduling capability, API OAuth/consent/quota runtime, explicit Vercel rewrites, Current Handoff, Roadmap and Full Report.

## Findings

Production only advertises authorization_code, S256 and catalog:read. Initialize without a token is 401. Four consent/code records had expired, with zero active at this readback; cleanup job absent. Existing RPCs are invoker and service-role only; FORCE RLS is in place. No secret values were read. Did not invoke the production quota RPC on new test data. Prior native OAuth consent and eight tool calls are distinct from renewal acceptance.

## Changes made

- Opt-in INT005_MCP_REFRESH_ENABLED. No change to the current no-refresh behavior when off. New tokens have seven-day maximum grant lifetime, five-minute access tokens, single-use opaque refresh tokens stored only by digest and atomic rotation bound to the same client, owner and resource. An old token replay revokes its grant; status and active owner/Google link are checked when using a grant-backed bearer. Storage outage fails closed; quota is unchanged. Standard refresh-token revocation endpoint. The host's actual disconnect behavior still needs end-to-end verification.
- The code exchange and first refresh record are atomic. RPCs use invoker and empty search_path, private storage with forced RLS, and service-only EXECUTE. Use existing Supabase Cron for bounded expiry cleanup of consent/code grants and expired refresh families. No deletion of identity or product records.
- Preserve eligible legacy bearer tokens until their existing five-minute expiry. They cannot be retroactively refreshed: after opt-in, the existing private connection must consent/reconnect once to receive its first refresh token.

## Checks

Focused HTTP handler, quota, consent and shared MCP tests passed; SQL exercised on an isolated PostgreSQL engine with synthetic roles and a Cron registration stub. New live remote HTTP compatibility, actual scheduled Cron runs and multi-worker behavior await gated release verification. Full gate log in release evidence.

## Risks

Strict refresh rotation revokes a family on replay, including two genuine simultaneous refreshes. Test the native host through expiry and a normal concurrent-use pattern without flooding or retrying reused tokens. A private client's Disconnect button may only remove local credentials; verify if it actually calls the revocation endpoint. Do not claim immediate revocation of old pre-refresh tokens. Seven days is absolute, then fresh consent is expected. Existing protected endpoint and intended public submission are separate. Public pilot uses a shared 60/min aggregate limiter, not per-client availability.

## Not touched

No production SQL, ENV, deployment, changes to the private app or accounts; no public endpoint activation, app creation or submission. Commit: not created. Candidate base: 45508d8.

## Next step

1. Authorize one commit/push/PR; run exact-head CI.
2. After separate SQL approval, apply only this additive migration using the approved Production path with the existing grants schema and pg_cron; read back permissions and one real scheduler result. Never clear live tokens or account rows during verification. Disable scheduled cleanup using the job name only if required and separately authorized.
3. After separate release approval, deploy code with both gates off, then activate only the named flags in Vercel Production in the approved sequence. Use the existing deployment paths and verify exact SHA. The owner should reconnect once through native ChatGPT, then exercise all eight tools before/after 300s through the same connection. Check revoked and reconnect behavior through the platform, and observe normal rate limiting without a production burst. Feature-off rollback does not preserve new grant sessions; do not drop tables as a rollback.
4. Enable separate anonymous `/mcp/public` only after approval, verify an independent ChatGPT account and complete publication prerequisites. Keep `/mcp` protected.

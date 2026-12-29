---
title: Masters public contacts trusted session compatibility
owner: Release Manager
status: Review
source_of_truth: false
last_review: 2026-12-29
next_review: 2026-12-29
---

# Agent report

## Task

Allow the current master to publish explicitly selected public messenger links from the existing cabinet. Preserve phone/Instagram and owner ACLs.

## Findings

PR #1790 main c820ff2: CI 52475190554 and VPS 52475190481 SUCCESS; Vercel dpl_3YeTnoFashkVNoVKwt7sJsL4FtwZ READY. Canonical contact API invalid ID 400, GET 200, no-bearer PUT 401. Stale n8n gateway URL was corrected to dedicated HTTPS Caddy route; secret unchanged. Authenticated owner cabinet can load the public snapshot but save fails. Production read-only query confirmed the profile owner has an app identity whose subject is not present in native auth.users. GO IRL Edge session issuer signs application JWTs, not ordinary Supabase Auth sessions. Native getUser cannot be the verifier for those sessions.

## Changes made

Cryptographically validate the existing Edge-issued HS256 token using existing server-only signing secret, issuer, audience, authenticated role, valid subject, user key and expiration. Pass original verified token to existing owner-scoped RPC through the same access-token client configuration as the cabinet. RPC still verifies current ownership and current professional role; mismatch forbids writing. No schema, auth provider, role, key, credential or endpoint changes. No stored contacts or client data are included in tests or logs.

## Checks

Local repo:check, lint (no errors), typecheck, build, full test suite PASS. Focused 32/32: legit signed application JWT, expired/forged/wrong issuer/role/audience, missing bearer, other profile and owner RPC failure rejected, method-specific store routing, public GET, real synthetic SQLite readback. Owner session save must be tested after exact-head CI and deployment.

## Risks

Do not bypass the owner RPC or treat native auth user absence as consent. Keep production previous release until exact-head CI passes. Rollback by reverting the bounded contact adapter patch. Production data remains unchanged until actual owner UI save and readback.

## Next step

Obtain explicit release approval for this additional fix. Run exact-head remote CI, merge, confirm VPS and Vercel, verify authenticated owner PUT and independent public GET, then confirm public messenger links.

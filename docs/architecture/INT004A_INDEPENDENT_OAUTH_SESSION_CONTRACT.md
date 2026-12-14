---
title: INT004A Independent OAuth Session Security Contract
owner: Security Lead
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# INT004A — Independent OAuth Session Security Contract

## Status and scope
DEV design gate only; not implemented or approved for activation. Baseline 64a15aa1fd93a5acde3926f7b11a38327e45742a; UI CI 49179287581 SUCCESS. Existing isolated security CI 49176789857: 75/75 tests. No production changes. SEC01–SEC03 remain open until implementation and independent CI evidence.

## Mandatory acceptance criteria
- SEC01: Separate opaque, cryptographically random session identifier with 256-bit entropy; persist only its digest. Never copy original JWT into cookie, URLs, logs or new client storage. Scope exclusively chatgpt:identity:link. Existing canonical account only, no account creation or email matching.
- SEC02: TTL at most 600 seconds and never beyond verified source session expiry. Secure HttpOnly SameSite=Lax host-only cookie, Path=/, __Host- prefix. Server-side expiry, revocation, rotation, single-use completion and bounded cleanup. Logout/account switch must invalidate relevant bridge sessions. Missing revocation capability blocks activation.
- SEC03: Final identity-link operation must atomically validate active canonical account, unexpired unrevoked session, matching user/client/scope and unused state. Revocation and link must serialize consistently: if revocation commits first, link is denied. Successful link consumes session; conflicts never transfer ownership.
- SEC04–SEC07: exact DEV origin and preview branch/environment, explicit server flag default OFF, independently verified dependencies and official registered OAuth client. Missing configuration denies before external I/O. Session/start/revoke POST, callback GET; all disabled routes return 404. Same-origin POST, reject ambiguous inputs and direct route bypass. Rate limit session issuance; confirm browser lifecycle and Vercel rewrite behavior.
- Retain state, nonce, PKCE, atomic replay prevention, provider signature verification, function-only database permissions, no production grants or migrations. Separate test fixtures from actual infrastructure.

## Independent regression acceptance matrix (25 scenarios)
1. Issuance (4): valid canonical session; invalid signature; wrong issuer/audience; inactive or missing account.
2. TTL (3): source expiry caps TTL; absolute maximum 600 seconds; expired bridge denied.
3. Scope isolation (3): unrelated API denied; wrong client/scope denied; no original JWT in cookie/storage.
4. Revocation (4): explicit revoke; logout; account switch; rotation invalidates old session.
5. Canonical identity (4): matching identity; mismatched account denied; provider conflict denied; no account creation/email merge.
6. Concurrency (4): state replay denied; concurrent finalization at most once; revoke-first denies link; link-first leaves consistent consumed state.
7. Permissions (3): runtime direct table access denied; PUBLIC execute denied; maintenance-only bounded cleanup.
Additional route and browser acceptance: disabled 404, non-DEV host/branch/environment denied, absent adapter denied, cross-origin rejection, direct API/rewrite parity, real browser E2E and cookie cleanup. All new tests NOT RUN.

## Release gate
No activation until all acceptance evidence exists, independent security review passes, real DEV adapter and official client are confirmed. Production requires separate explicit approval.

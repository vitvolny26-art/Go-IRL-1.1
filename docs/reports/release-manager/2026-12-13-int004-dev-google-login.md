# INT004 — Existing GO IRL TEST profile through Google

Base: `52d336d`, `dev/int002-mcp-reconcile`. This is a local patch, not a release.
No merge/deploy target; production unaffected.

## Behavior

- Only the explicitly enabled branch Preview may start Google sign-in. The server requires the exact TEST Supabase origin and a TEST publishable key. It uses a short-lived, signed HttpOnly flow cookie and S256 PKCE; the Supabase session is exchanged and verified server-side and never returned to the browser or CI.
- The user must have exactly one active Google identity linked to an existing active GO IRL account already present in the DEV account registry. The exact subject, not email or an input user ID, identifies the record. Missing or conflicting links fail closed. No GO IRL user/link row is created or modified.
- A five-minute cookie opens the original MCP consent page; login alone gives no MCP token. Existing consent, denial, code redemption and token scope remain in force. Supabase Auth itself may create its own first-login authentication record; this is separate from the GO IRL profile.
- No call to the regular `verifyGoogleSession` Edge Function, which has a different purpose and may enroll new GO IRL profiles.

## TEST handoff (not performed by this patch)

1. Verify the TEST project `fgajrdwtpvmhgnxhwjqs` and apply `int004-google-login-test-only.sql` to that project only. This is intentionally outside production migration directories. The schema/function are private and the restricted DEV database login has only a lookup grant.
2. There were no active Google links in the TEST environment at preflight. Use an existing approved TEST profile with a verified active link and matching DEV account registry entry; do not copy any production identity, infer ownership by email or manufacture proof. Until that is available, a real Google callback should return a safe refusal without creating a GO IRL profile.
3. Enable `INT004_GOOGLE_LOGIN=true` only for `dev/int002-mcp-reconcile` Preview; `VITE_SUPABASE_URL` and the publishable key must belong to TEST. Build only the approved commit once. After the immutable Preview hostname is known, allowlist only its exact `/oauth/google/callback` for this pilot in Supabase TEST. Never use a wildcard or route the old Preview through production auth.
4. Verify one real browser pass with the confirmed TEST identity: Google → exact existing profile → consent/denial → registered client callback → authorized MCP read-only smoke. Verify missing-link failure, too. Do not mark authenticated MCP as green on an anonymous 401 or local fixture.

Rollback: disable the exact Preview flag and remove the exact TEST callback allowlist entry. Removing the private TEST lookup requires separate approval. No production authorization keys are needed.

## Local evidence

- Repository checks, lint (three existing warnings), TypeScript and build passed.
- Full Vitest suite: 2,469 passed, 7 skipped. OAuth subset: 50 passed, 4 skipped.
- PostgreSQL fixture (PGlite): checked database guard, exact ACTIVE identity/account mapping and missing, disabled, revoked and wrong-provider denials. Verified anonymous and authenticated DB roles cannot call the function and the DEV login cannot read the underlying identity table. The fixture uses its local template database name; the delivered SQL keeps the normal TEST database guard.
- Live provider redirects to the independently configured TEST Google client; live profile linking, browser consent and authenticated Preview smoke are not claimed.

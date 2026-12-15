---
title: INT004 Preview TEST pooler
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-14
---

# INT004 — DEV Preview Google callback 503

## Task

Continue the Google sign-in pilot on PR #1645; current remote head is
`356c82e055889dcbdc932f3e09430aeb8d696a69` (`356c82e`).
Merge target: none. Actual deploy target: none.

## Files inspected

DEV OAuth Preview dispatcher, Google callback, dedicated pg adapter and their
tests; existing pilot release report; Supabase TEST Connect and role configuration.

## Findings

Supabase Auth returned successful responses for the code exchange and Google
identity read in the prior browser attempt. TEST lookup now returns exactly the
one authorized profile. The Preview used an IPv6 direct endpoint; Supabase TEST
shows its IPv4-compatible shared transaction pooler on port 6543. That transport
mismatch is a likely explanation, not a confirmed live diagnosis. The local
executor could not resolve the pooler address, so it did not test TLS against
the live service. TEST database role inspection confirmed LOGIN, no elevated
flags, and an existing database-role statement timeout.

## Changes made

Only the already gated DEV branch Preview uses the verified TEST pooler host
`aws-1-eu-west-3.pooler.supabase.com`, the exact TEST tenant, the same dedicated
role and password, enforced TLS verification and bounded client query time.
The queries stay unnamed, with no cross-request state. A failed Google callback
logs only a fixed phase and an allowlisted error code; no raw exception message,
identity, auth code, token, or credentials. Existing consent and session guards
are unchanged. Idle pool errors are handled without emitting raw exception data.

## Checks

Focused OAuth/Preview tests: 17 passed, 1 intentional skip.
PASS: repo:check, lint (three existing warnings), typecheck, build, test,
and diff whitespace check. Main Vitest suite: 2,472 passed, 7 intentional
skips; auxiliary test suites also passed. Live positive E2E is pending.

## Risks

The role's real password authentication and certificate chain on the new
transport have not yet been verified from Vercel. A fresh exact Preview host
requires one exact callback allowlist entry in TEST. No wildcard.

## Not touched

No commit, push, merge, Preview deployment, SQL write, credential change,
production, or DNS change in this pass.

## Next step

Once explicitly authorized: one commit/push to `dev/int002-mcp-reconcile`,
one exact Vercel DEV Preview (reuse its automatic build, no duplicate redeploy),
one exact callback allowlist entry in Supabase TEST, and a real existing-profile
login/consent/MCP check. Do not retry login on the old Preview.

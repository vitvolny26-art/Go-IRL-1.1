---
title: INT004 Preview certificate verification
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-14
---

# INT004 — DEV Preview callback TLS failure

## Task

Verify the authorized single Preview for commit `1787fa0` on PR #1645.
Merge target: none. Actual deploy target: Vercel DEV Preview only.

## Files inspected

DEV OAuth Preview configuration, corresponding tests, Supabase TEST SSL
Configuration, GitHub Actions and exact Vercel Preview function logs.

## Findings

Deployment `dpl_CbvXuVTabp9Fg6YUCewE3c1Lttus` reached READY. The exact
callback was added to TEST; existing redirect and Site URL were unchanged.
Discovery returned 200; anonymous MCP and a callback lacking proof returned
401. The real Google TEST browser callback returned 503. On that exact
deployment the callback logged `lookup SELF_SIGNED_CERT_IN_CHAIN`; the
new host was reached but the database server's TLS chain was not trusted
by the runtime's default CA store. GitHub Actions: five passed and MCP SDK
Preview smoke failed. Authenticated browser consent and MCP are not verified.

## Changes made

Local follow-up trusts the public Supabase Root 2021 CA downloaded from the
exact TEST dashboard, solely for the fixed TEST pooler. Hostname validation
and rejection of an untrusted chain stay enabled. No changes were made to
global trust or to other connections.

## Checks

Public X.509 root parses and self-verifies. Valid through 2031-04-26.
DER SHA-256: 807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa.
Focused local test checks the exact verified root, exact pooler hostname,
and rejection of untrusted peers is configured. Live positive E2E is pending.

## Risks

The official CA and hostname still need to be verified in live Vercel
runtime before closing INT004. Do not remove certificate verification.
An immutable Preview needs its exact callback allowlisted in TEST.

## Not touched

No merge, production, DNS, new SQL, credential change, second push, or
second deployment in this release pass.

## Next step

Only after a new explicit approval, publish the local CA patch once to the
same DEV branch, use its single Preview, and allowlist only its exact callback
in TEST. Repeat the real Google callback and test MCP only via legitimate
explicit consent and the actual client registration.

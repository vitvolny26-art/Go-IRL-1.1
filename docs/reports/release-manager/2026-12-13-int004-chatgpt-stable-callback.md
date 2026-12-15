---
title: INT004 stable ChatGPT DEV callback
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-14
---

# INT004 — ChatGPT MCP client

## Task

Unblock live authorization of a private ChatGPT MCP client after successful
Google sign-in on `c1df12f`. Merge target: none. Actual deploy target: none.

## Files inspected

Exact Preview OAuth discovery, consent, redirect handlers and tests;
CI workflow int005-mcp-sdk; ChatGPT Add Custom MCP form and official OAuth docs.

## Findings

ChatGPT discovery accepted exact DEV Preview /mcp. In the same unsaved form,
switching Preview host changed the generated callback ID; restoring the host
restored the earlier callback. Neither is the ID allowed in the deployed build.
Merely replacing the Vercel variable with a fresh per-host callback and rebuilding
can repeat the mismatch. No custom plugin was created. The existing GO IRL DEV
plugin was not changed. CI does not have a valid short-lived access token.

## Changes made

Local DEV-only patch advertises RFC 9207 issuer support and returns the exact
discovered issuer for success and explicit user refusal on registered OAuth
redirects. A refused, expired, wrong-origin, or replayed form cannot mint a
code. Unvalidated requests still receive local failures, not redirects.
Existing PKCE, time limits, catalog:read scope, TEST profile and TLS are unchanged.

## Checks

Local tests cover issuer metadata, exact callback, grant and refusal,
no code on refusal, cross-origin rejection and consumed consent replay.
A live ChatGPT discovery and token exchange are not yet verified.

## Risks

OpenAI applies additional client eligibility checks; verify the UI actually
offers the stable callback before creating the plugin. Verify the callback
and issuer from same exact deployment. Connecting the ChatGPT client does
not supply a CI credential; authenticated CI remains a separate check.

## Not touched

No commit, push, Preview deployment, existing plugin modification, Vercel
environment change, Supabase write, production or DNS change.

## Next step

With explicit release approval, update only branch-scoped DEV Preview
INT004_REDIRECT_URI to https://chatgpt.com/connector_platform_oauth_redirect,
push once to dev/int002-mcp-reconcile, use its one exact Preview, and allowlist
only that exact Google callback in Supabase TEST. Verify ChatGPT discovery
chooses the stable callback, create the private read-only test client, obtain
real user consent and test the catalog. Do not copy tokens to chat or CI.

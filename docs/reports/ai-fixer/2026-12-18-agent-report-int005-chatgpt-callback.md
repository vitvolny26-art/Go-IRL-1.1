---
title: INT005 exact ChatGPT OAuth callback
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-18
next_review: 2026-12-19
---

# Agent Report

## Task

Prepare a local OAuth callback correction for the unsaved ChatGPT Plus connection form. Local baseline: `2128078` plus the existing unpublished INT005 owner-only patch. Merge target: GitHub main (no merge). Deploy target: none. No new commit.

## Files inspected

`api/_shared/go-irl-mcp-consent.ts`, `api/_shared/go-irl-mcp-oauth.ts` and their tests.

## Findings

Before live MCP OAuth discovery, the form supplied a connection-specific callback. Existing configuration accepted only the stable ChatGPT callback. An unsaved form is not evidence of the final, saved redirect URI.

## Changes made

Accept an exact canonical ChatGPT HTTPS callback in either the stable or connection-specific format at configuration time. Use one configured string for authorization and token exchange; do not allow arbitrary matching redirects. Local tests cover cross-connection rejection before code issuance or consumption, both callback formats, and retention of issuer identification in the callback.

## Checks

Repository hygiene, lint (three existing warnings), typecheck, build, focused MCP tests (41/41), and forward/reverse delta patch checks passed. Full test suite: PASS (2,468 Vitest passed, four skipped; auxiliary suites passed).

## Risks

The final callback and successful tool discovery in the real client are not verified. Never use the ID from an unsaved form as the canonical release setting.

## Not touched

No commits, push, PR, deployment, configuration, database, plugin or production state changes.

## Next step

Review the patch before requesting release authorization. Recheck the exact redirect displayed by the intended connection when MCP OAuth discovery is available; do not reuse the DEV registration.

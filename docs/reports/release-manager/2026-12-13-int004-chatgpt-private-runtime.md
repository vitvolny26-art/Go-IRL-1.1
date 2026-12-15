---
title: INT004 private ChatGPT OAuth runtime
owner: Release Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-14
---

# INT004 — private MCP client observed runtime

## Task

One authorized DEV-only rollout of `1e1eae2` and private catalog-read test.
Merge target: none. Actual deploy target: Vercel DEV Preview only.

## Files inspected

Exact deployment request logs, TEST aggregate OAuth consent/code records,
ChatGPT plugin form, DEV MCP handler, MCP discovery and tools specifications.

## Findings

Exact deployment `dpl_2LfVU3w7t8gMwo2HiQBQZHvCSZk7` READY, Google
callback added only in TEST. ChatGPT selected the stable callback and created
one private plugin. Google authorization and read-only consent completed;
TEST showed one consumed consent and one redeemed code. Vercel logged token
exchange HTTP 200 and one authorized MCP POST HTTP 200. ChatGPT still reported
it could not confirm the connection, so tool discovery and 8/8 live calls
are not certified. CI was 5/6 (authenticated MCP smoke red).

The source's modern `server/discover` response cannot satisfy the published
2026-07-28 result contract: it returns a singular protocol version, not
supportedVersions or resultType. This is a confirmed contract defect and a
likely explanation for the UI error, not proof of the client's exact rejection.

## Changes made

Local follow-up opts only the authenticated DEV stack into the modern
discovery and tool result envelopes. The shared public/default handler and
legacy clients retain existing behavior. No scope or authorization changes.

## Checks

Local tests cover modern discovery, all eight fixture tool calls, the
legacy initialize format, and the unchanged shared handler.

## Risks

A fresh DEV Preview must be tested before marking live catalog calls as
verified. Runtime codes and tokens must not be copied to CI or chat.

## Not touched

No second push/deploy, no merge, no production or DNS changes. Existing
GO IRL DEV plugin was not changed.

## Next step

Only after a distinct release approval, deploy the protocol fix once to DEV,
add its exact Google callback in TEST, and retest the private plugin with the
new exact DEV endpoint. Keep OAuth client and catalog:read scope unchanged.

---
title: Agent Report
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-13
---

# Agent Report

## Task

Fix the startup failure of the DEV Preview OAuth routes. Baseline: `5cd6866efe6cb07057a820f666aa3218c76a19f3` on `dev/int002-mcp-reconcile`. Commit: not created.

## Files inspected

`api/cinema.ts`, DEV OAuth Preview router, dispatcher, OAuth HTTP transport, session adapter, PostgreSQL driver adapter, `package.json`, `pnpm-lock.yaml`, Vercel rewrites and the repository verification configuration. Observed the existing DEV Preview returning HTTP 503 for OAuth discovery while its homepage returned HTTP 200.

## Findings

The Preview router used an immediately invoked `createRequire(import.meta.url)("pg")` expression. In a reproducible local Vercel Node File Trace 1.11.22 package of the real `api/cinema.ts` entry point, this expression left the `pg` entry out of the artifact. Running the isolated artifact reproduced 503 from both discovery routes and the MCP route. Driver initialization takes place before either discovery route can respond, without requiring a database connection. The deployed binary itself was not inspected.

## Changes made

Bind the `createRequire` loader to a local variable before calling it with the literal `pg`. This is a traceable form, introduces no dependency change and retains lazy, DEV-only initialization. Add six Preview regression cases for discovery, the unauthenticated MCP challenge, rejection of an unexpected host, and fail-closed environment/branch/TEST/callback gating.

## Checks

- Exact-baseline vs patched isolated packaging: transpile the repository source for Node ESM; trace the actual `api/cinema.ts` entry with `nodeFileTrace` using `mixedModules: true`; copy only traced files into a separate directory; run the exported handler with synthetic Preview settings. Baseline: 107 traced files, no `pg/lib/index.js`, all three checked routes 503. Patched: 178 traced files, `pg/lib/index.js` present, authorization-server metadata 200, resource metadata 200, anonymous MCP 401. No database connection was needed.
- OAuth suite: 44 passed, 4 skipped across 11 files.
- `pnpm run typecheck` PASS.
- `pnpm run lint` PASS (three warnings, zero errors).
- `pnpm run build` PASS (dynamic-import warnings).
- `pnpm run test` PASS (main Vitest run: 2,463 passed, 7 skipped; additional scripted suites passed).
- `git diff --check` PASS.

## Risks

Local Node File Trace reproduction is not a new Vercel runtime check. Real ChatGPT consent, an authenticated existing TEST account, and TEST DB TLS/token redemption still require verification on the next authorized DEV Preview. Do not treat anonymous MCP 401 as authenticated MCP success.

## Not touched

No GitHub writes, commit, push, PR, deploy, Production, RLS, SQL, migrations, secrets, or database data. No changes to the Preview/TEST trust boundary, the configured redirect allowlist, token validation, or any production fallback.

## Next step

Review the patch and authorize commit/push separately to the existing DEV branch before exact-SHA Preview verification. Once the new Preview is ready, check both discovery endpoints, then run ChatGPT consent and canonical TEST-account linking against its exact preview origin.

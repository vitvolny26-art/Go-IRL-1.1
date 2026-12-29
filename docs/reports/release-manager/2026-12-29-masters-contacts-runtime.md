---
title: Masters public contacts runtime isolation
owner: Release Manager
status: Review
source_of_truth: false
last_review: 2026-12-29
next_review: 2026-12-29
---

# Agent report

## Task

Restore production public master contact readback and owner-only publication.

## Files inspected

Public contacts handler, production adapter, publication contract, provider SDK, existing tests and VPS store.

## Findings

- Fresh main `70bfab0` preserves method-specific private HTTPS routes and PUT readback. CI 52472583464 passed.
- VPS/Caddy dedicated storage was tested with 401 unauthenticated, 200 authenticated; no public listening port or Supabase contact writes.
- On `54095a9`, Vercel returned 503 even for invalid input. On `70bfab0`, invalid input returns 400 and a valid GET returns 503 unavailable. The VPS store log did not show a corresponding GET from the latest Vercel request.
- No real contact data was changed.

## Changes made

Resolve only operation-specific configuration, preserve both contact-store route formats and owner verification, reject redirects, add bounded diagnostics with fixed labels, status codes and allowlisted transport reasons. No new endpoint. No secret values, payloads, user identifiers or arbitrary exception messages logged.

## Checks

Local focused tests cover invalid requests, missing bearer, missing configuration, unauthenticated access, actual SDK initialization failure, exact method-specific endpoint handling, foreign owner, and PUT readback. Local repo:check, lint (0 errors, five unchanged warnings), typecheck, build and test PASS. Targeted 22/22; Vitest 3014 passed / 4 skipped, all additional Node test gates passed. Exact remote CI and runtime results must be recorded before release closure.

## Risks

A correctly configured Vercel runtime is essential. Public GET must return 200 and verified owner PUT must return 200 with matching readback; green CI alone is insufficient. Rollback: revert this bounded code change, retain isolated service and prior environment config.

## Not touched

Auth identity model, roles, RLS, SQL, migrations, client records and other integrations. No new secret, domain or production data mutations by this patch.

## Next step

Run exact-head CI and merge gate, then verify Vercel and VPS release and runtime status. If the functional API still returns 503, inspect the sanitized diagnostic, not secret values.

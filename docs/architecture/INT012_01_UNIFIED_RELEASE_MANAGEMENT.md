---
title: INT012.01 Unified Release Management
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# INT012.01 — Unified Release Management Architecture and Master Plan

## Scope and baseline
Subdirection of INT012, not a thirteenth stage. INT012.01 estimated 15%, INT012 30%, INT000 49.2% (590/12), unchanged. Documentation-only DEV design; no production authorization or implementation implied. Preserve existing Vercel-first deployment authority and current product scope.

## Observed evidence (14 December 2026)
- GitHub main 7b8da8961f99c74e8267f96c0afe74feb4748a69, PR #1650 merged, CI 49166647063 SUCCESS 16/16 steps.
- Vercel production dpl_6w39oAf24AhhGFFHX4TbCwCZKr1M READY, exact SHA matches main, go-irl.fun alias assigned. Browser runtime not verified.
- VPS workflow 49166647114 SUCCESS; self-hosted deploy job 151248279909. Current workflow waits for CI on push but manual dispatch skips wait-for-ci; exact main check exists. Health check probes go-irl.fun and fixed SW string, not an independent VPS origin or SHA. SentinelX host connected; nginx unit not found; inbound worker status denied by agent policy. VPS runtime SHA unknown.
- React/Vite shared web/Telegram codebase confirmed by src/clientSurface.ts and src/launchSurface.ts. BotFather live Mini App URL and WebView E2E not verified.
- ChatGPT Site separate release lifecycle; native login/logout/deletion user-confirmed and canonical identity DB verified (prior INT004 audit). Actual Sites release ID and supported automated publication interface not verified. Do not equate Sites release with GitHub SHA.
- public/manifest.webmanifest and public/service-worker.js present; fixed offline-v6 cache key; general same-origin GET fallback may cache personal responses. Review explicit public-only cache allowlist, no private API caching, and safe upgrade flow. package.json version 0.1.0 is not a release identifier.
- No live registry, version probes, watchdog or cross-platform release gate verified.

## Design
GitHub source of truth -> exact-SHA CI + immutable artifacts -> approved release orchestrator -> platform adapters (VPS, Vercel Web/PWA, Telegram Mini App, ChatGPT Site) -> independent observed-version probes -> Supabase registry -> n8n read-only monitoring, Telegram alerts, dashboard and reviewed documentation. Shared API/MCP, canonical identity, design tokens and i18n; preserve separate native Sites UI. If Telegram uses the same verified Web origin, reuse its build, but observe actual Telegram WebView separately.

Release ID links compatible component versions, not necessarily identical binaries or commit hashes. Manifest fields: release_id, component, environment, git_sha where applicable, artifact digest/build ID, platform deployment ID, API/MCP contract versions, schema compatibility range, build timestamp, previous stable release and evidence references. Immutable target manifest; observed state is separate. Minimal no-store version endpoint from actual deployed artifact; never derive observed SHA from target config or central registry. No credentials, personal data or internal topology in public metadata. Sites manual attestation until supported API is verified; unknown is never PASS.

Proposed registry: release_registry (target and lifecycle), release_components (expected/observed versions and platform IDs), release_checks (append-only timestamps, outcomes, evidence). Unique release/environment/component keys; least privilege, RLS, separate DEV/PROD, idempotent writes and retention. No database changes in this task.

## Release gate and reconciliation
One approved exact-SHA release, serialized per environment, validate CI for every trigger including manual, reject stale or unapproved SHA, no automatic production mutation by watchdog. Build/stage compatible components, test API/auth/schema compatibility, use expand-contract changes and support N/N-1 clients during rollout. Promote only approved production-compatible artifacts, verify aliases and actual per-origin probes, Telegram WebView and Sites published version. Mark VERIFIED only when all required probes fresh and matching, smoke/security checks pass. States PLANNED, PREPARED, APPROVED, DEPLOYING, PARTIAL, VERIFIED, DRIFT, FAILED, ROLLED_BACK, UNKNOWN. Rollback uses previous compatible artifact with approval; never blindly reverse schema or identity data. Record partial deployment and recovery evidence.

Watchdog proposed every 15 minutes (not activated): read expected manifest, bounded probes, compare per component, distinguish drift, unknown, stale and temporarily rolling out; deduplicate alert by release/component/reason, alert on recovery, no deployment or rollback permissions. GitHub Actions executes authorized release; n8n coordinates and monitors, does not bypass human gates. Documentation updates are reviewed mirrors under existing governance policy.

## Master Plan
| ID | Priority | Status | Acceptance |
|---|---|---|---|
| INT012.01.01 | P0 | PARTIAL | Inventory actual versions, VPS origin, Telegram URL, Sites release |
| INT012.01.02 | P0 | PLANNED | DEV manifest schema and independent probes, mismatch/stale tests |
| INT012.01.03 | P0 | PLANNED | Exact-SHA CI gate for push/manual; approval, concurrency and no bypass |
| INT012.01.04 | P0 | PLANNED | Web/Mini App shared build, WebView and PWA cache safety tests |
| INT012.01.05 | P0 | PLANNED | Independent VPS artifact SHA and service health |
| INT012.01.06 | P0 | DEV PATCH | Sites receipt + independent loopback manifest check; live publication/readback not verified |
| INT012.01.07 | P1 | PLANNED | Isolated registry fixture, RLS, idempotency, audit trail |
| INT012.01.08 | P1 | PLANNED | Watchdog draft, drift/unknown/recovery tests, no write authority |
| INT012.01.09 | P1 | PLANNED | Coordinated rollback drill and compatibility checks |
| INT012.01.10 | P2 | PLANNED | Actual 4-platform dashboard and reviewed documentation sync |

Next: INT012.01.02 in isolated DEV only. No production deployment, CI dispatch, VPS changes, migrations, secrets, bot settings or Sites publication authorized by this document.

### INT012.01.06: ChatGPT Sites verification (DEV)

The adapter in `scripts/release-dev/sites-adapter.cjs` is read-only and
loopback-only. It does not publish to Sites or use hosting credentials. The
operator first records the expected Sites project, saved version ID and
number, deployment ID and URL for the planned release. Do not copy these values
from the observation under review. Then check two independent sources:

1. Sites version and deployment records must agree on project, version,
   deployment, and URL. Only a fresh observation of a successful
   `publish` qualifies, never `preview`. A successful historical deployment
   record alone does not establish which version is being served now.
2. Read `/version.json` independently from the expected DEV origin. The
   artifact must already contain the release manifest; do not generate the
   response from the registry or the expected target at request time.
   Keep the unified `release_id` and artifact `build_id` distinct from the
   platform identifiers. For `chatgpt-site`, the manifest's `git_sha` is
   `null`; a recorded Sites source commit is only provenance and is never
   substituted for the Website or Vercel SHA.

`MATCH` requires both checks. A valid but different live manifest is
`DRIFT`; missing, ambiguous or malformed evidence is `UNKNOWN`; an expired
observation is `STALE`. This checks the manifest identity, not every served
asset byte, and is not production certification. A separately authorized
Sites release with live readback and functional smoke is still required.

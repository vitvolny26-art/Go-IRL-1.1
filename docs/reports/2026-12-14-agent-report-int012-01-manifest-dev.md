---
title: INT012.01.02 DEV manifest and version probe
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Implement isolated first version of Release Manifest and Runtime Version Probes.
## Files inspected
Architecture contract at a397ad87, Vite config, package scripts, Service Worker, workflow inventory, ESLint config.
## Changes made
scripts/release-dev/release-manifest.cjs: strict allowlisted public DEV manifest, actual artifact tree digest, fresh observation classification MATCH/DRIFT/UNKNOWN/STALE, bounded loopback HTTP GET with no redirects, no-store required. scripts/release-dev/build-release.cjs: explicit DEV only, exact clean git checkout, fresh temporary Vite artifact, full SHA and digest derived from build output. Separate native Sites git SHA null allowed; native artifact attestation not implemented. Tests use synthetic inputs and real loopback server. Dedicated GitHub-hosted CI on exact DEV branch only; no production credentials or deploy.
## Checks
CI requested by isolated push; results pending verification at commit time. No production runtime checks.
## Risks and limitations
This is DEV only. The HTTP probe is deliberately loopback-only, not a live platform adapter; remote origin allowlist, hosting no-store headers, WebView independent verification, Sites release attestation, VPS runtime, registry and watchdog are future work. Manifest digest excludes version.json; a remote manifest assertion alone is not cryptographic proof of deployed asset bytes. API/MCP and schema values are operator-supplied fixture metadata, not measured compatibility. Existing production build and Service Worker unchanged.
## Not touched
main, Vercel production, VPS, Supabase, n8n, bot configuration, Sites, secrets. No release activation.
## Next step
Read CI results and test actual generated artifact over a local static server before extending platform adapters.

---
title: INT012.01 release architecture documentation
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Record Unified Release Management architecture and master plan in DEV.
## Files inspected
AGENTS.md, DOCS_INDEX.md, README.md, docs/onboarding/CHATGPT_PROJECT_SETUP.md, docs/reports/README.md; prior audit of ci.yml, vps-deploy.yml, self-hosted-verify.yml, vercel.json, package.json, clientSurface.ts, launchSurface.ts, manifest and service worker.
## Findings
Exact main and Vercel SHA match; VPS workflow green but independent runtime SHA unknown. Sites release and Telegram live URL pending. Manual VPS CI bypass and weak health check identified.
## Changes made
Documentation-only draft docs/architecture/INT012_01_UNIFIED_RELEASE_MANAGEMENT.md; no change to authoritative deployment policy.
## Checks
NOT RUN — docs-only. Prior main CI 49166647063 SUCCESS.
## Risks
Unverified runtime probes, Sites publishing API, PWA cache boundaries and Telegram configuration.
## Not touched
Production branch, deployments, workflows, VPS, DB, n8n, bot configuration, credentials.
## Next step
INT012.01.02 isolated DEV manifest and version probe contract.

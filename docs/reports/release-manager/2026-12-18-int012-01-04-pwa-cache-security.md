# INT012.01.04 — PWA / Mini App private cache security

Date: 2026-12-18 (Europe/Prague). Role: GO IRL Release Engineer / QA.
Repository: vitvolny26-art/Go-IRL-1.1; exact main base: 13ab8fb67af27745274bdb09f70d44c3b5eabaed; task branch: `int012/pwa-cache-security-20261218`.
Merge target: GitHub main; deploy target: none. Owner authorizes one commit/push/Ready PR, CI, branch-specific Vercel Preview exclusion; no DEV, merge or deploy.

## Evidence and patch scope

- Existing production worker source matches main on both public Vercel and Caddy VPS (2026-12-17: 2/2 SHA-256 matches). No actual user-data exposure established. Unrestricted GET Cache Storage policy could retain private/no-store responses.
- Rotate GO IRL cache namespace to v7; remove older GO IRL cache namespaces on activation; preserve unrelated caches and offline navigation fallback. Network-only same-origin GET except explicitly allowed anonymous public artwork; reject private/no-store/no-cache and credential-vary responses.
- `public/service-worker.js`, `scripts/test-service-worker-cache.mjs`, `src/services/serviceWorkerArtworkCache.ux.test.ts`, `.github/workflows/vps-deploy.yml` (only expected health marker), `vercel.json` (only branch-specific Preview exclusion), this record.
- Prepared patch SHA-256: 71d84d7261817f50deb7f4be1c3eb23891f448df6ce303d6223e7fdbaca6dbd5. Base and patch blob identity verified. Node VM synthetic regression suite: baseline 2/17 passed; candidate 17/17 passed, repeated 2026-12-18. Syntax and patch application/whitespace PASS. Full repository CI pending at time of commit; subsequent PR body and Google Drive evidence record exact SHA/run/result.
- Base exact-main CI: https://github.com/vitvolny26-art/Go-IRL-1.1/actions/runs/49994988421 (success).
- No production mutation, no Preview, no workflow activation or deployment. No rollout or rollback required; if later authorized and deployed, existing controlled release mechanism is the rollback path, subject to separate approval.

## Acceptance still open

Exact-head CI (repository check, diff, test, typecheck, lint, build, bundle); real Android PWA update and cache purge, WebView/auth E2E, BotFather URL verification after an authorized release. Do not interpret synthetic tests as production E2E. No merge/deploy without separate explicit authorization.

Documentation: [Master Roadmap](https://docs.google.com/document/d/1prYTxc11nlGMPbvj0mZgxeUvYFqUsR9wFd_UUJrDqME/edit), [Current Handoff](https://docs.google.com/document/d/1c6bUZ8ogqVLb3c5A9opt9aw9XCZ0Y8CQMbNeYbLOfxc/edit), [Full Report](https://docs.google.com/document/d/1b7lg7JAgMf4a1jG0UvvNAZ66G64JEaObiiJROy00DBU/edit).

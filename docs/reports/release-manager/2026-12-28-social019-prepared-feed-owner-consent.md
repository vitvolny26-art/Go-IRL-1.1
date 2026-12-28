---
title: SOCIAL019 prepared feed owner consent
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---

# Agent report: SOCIAL019

## Task
Prepare authenticated consent for the exact approved Czech feed artwork and caption in the master's cabinet. Two posts (Facebook and Instagram feeds), 14 days from acceptance, no Stories. The profile owner has already accepted MASTER001 and the superadmin has confirmed it; owner evidence is real. This draft must not submit or publish anything.

## Files inspected
Existing MASTER001 administrator directory and authorization, master workspace promotion panel, SOCIAL016 owner evidence, SOCIAL017 immutable feed intake, SOCIAL018 controlled shared review gate, current main 3224399. Approved Viktor artifact SHA256 `ba112bcf1c3bff47dbb65c922d99f29178066526838888ac949f4422f8ed1a00`, caption file SHA256 `759c171f8218d063061a5cde66bfa2f0ed99c14274ca717bef69af2412714a48`, canonical `/master/massage/viktor/cs`.

## Findings and changes
Existing SOCIAL016 checkbox is explicitly four placements and cannot represent exact feed-only consent. The proposed SOCIAL019 creates a separate, owner-bound 7-day request. Admin uploads the immutable exact JPEG and Czech caption through the existing endpoint and selected cabinet; server validates decoded 1200x900 JPEG, SHA256, canonical link, active superadmin and confirmed owner. Readback is required after upload and request. The master sees the original private JPEG, caption, exact 14-day two-feed scope and a separate explicit checkbox; wrong owner, tampering, catalog change, expired/revoked requests are blocked. The master can revoke; repeated acceptance cannot extend consent. An internal service-only evidence RPC exposes only current accepted evidence. Existing legacy promotion remains available for accounts without any prepared request. No new endpoint, Meta action, n8n send, campaign, or provider call. The actual consent is not assumed to be independent editorial/media verification: moderator rights verification and campaign staging are subsequent separate steps.

## Checks
- Local PGlite isolated PostgreSQL: 20/20 assertions, including role/issuer, ownership, private exact asset, duplicate, immutable hashes, 14-day expiry, idempotency, catalog invalidation, revoke. Actual TEST project additionally: exact migration with only namespace substitutions, real predecessor owner/auth/superadmin functions, 23/23 PostgreSQL assertions; transaction rollback verified fixture schemas and real table absent. PROD SQL pending.
- Full pnpm run test: 2941 passed, 4 skipped, all supplemental scripts passed.
- TypeScript, repository hygiene, full lint (0 errors, 4 pre-existing warnings), build and git diff --check PASS.
- Focused Vitest: 7/7 PASS including incumbent master launch tests.

## Risks
Must apply exact additive migration and verify ACL, storage bucket policy and role claims on isolated TEST before release. Validate with synthetic accounts, including owner/foreign asset read, without real publication. Check real owner preview after upload via the authenticated cabinet; do not impersonate master. Private object may remain orphaned if a storage upload succeeds and SQL fails ambiguously; it is inaccessible to owners without its bound request. Clean only proven orphan objects by exact path in a separate reviewed maintenance task. Existing auto campaign pathway unchanged. A future moderator workflow must consume this exact evidence and enforce scope/expiry/revocation before creating a manual campaign and rights entry; do not use old four-placement consent to substitute.

## Not touched
At preparation snapshot: no commit/push/PR/PROD SQL/VPS/Vercel/n8n/campaign/live request/provider post. TEST isolated schema assertions completed and rolled back. Main remains 3224399 at start of preparation. No secrets or personal customer data entered. No Stories.

## Next step
Explicit approval for TEST SQL, commit, push, PR, GREEN exact-head merge, PROD SQL, VPS/Vercel and creation of one real Viktor request from exact approved asset/caption. After acceptance, check real evidence; prepare verified moderator rights and feed-only campaign separately. No publication authorization in this release.

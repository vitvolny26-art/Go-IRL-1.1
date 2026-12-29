---
title: MASTER001 M01–M03 — staged safe intake
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-29
next_review: 2026-12-30
---

# MASTER001 M01–M03 — staged safe intake

## Task
Use existing Webflow, Zoho and n8n workflows; one universal form; no PII persistence outside Zoho. Base main ede0e5a. Commit: not created. PR #1774 head 785621f remains open/draft/conflicted and is not included in this local patch.

## Files inspected
api/admin/session.ts, api/_shared/vercel-handler.ts, vercel.json, API and existing workflow contracts, Webflow GO IRL Beauty forms/pages, Zoho Leads metadata, lead-form-handler and Master Lifecycle graphs.

## Findings
The existing native Webflow forms are not a dedicated master intake. Active lead handler has public unauthenticated webhook, generic Zoho create, generic Telegram notice; old Google Sheets description is stale. GROOMING018 still reads legacy Sheets. The existing active workflow must remain unchanged until deliberate cutover.

## Changes made
- Created unpublished Webflow page master-registration (page 6b3393bedb41d21c5e1f8c76) with profession-dependent preview and disabled submission, no Webflow native form or network/browser persistence. Consent wording is a draft placeholder.
- Added feature-gated /api/master-intake rewrite through the existing admin transport (no new Vercel function). Exact origin, bounded JSON intake, consent, canonical request ID, fail-closed challenge verification, pinned n8n relay; secrets never in client code. Disabled unless all prerequisites are explicitly configured.
- Prepared version-bound patch generator for existing n8n workflow. Applied draft operations and bound existing Zoho credential in both HTTP nodes; active version 4175a2af remains 4 nodes. Draft bc432489 is 9 nodes, disabled authenticated webhook, old Zoho/Telegram nodes disabled and disconnected, no publish. Manual test nodes removed and manual/error/success/progress logging disabled again.
- Existing inactive Master Lifecycle fixture verified technical receipt and duplicate stop; stays inactive. No parallel workflows created.

## Checks
- Zoho External_Request_ID unique, case-insensitive. Direct synthetic create/readback/retry verified.
- Existing lead handler manual synthetic #74753: create+readback SUCCESS, status 200.
- #74756: duplicate variant initially failed; actual Zoho v2 response exposes details.id rather than v8 duplicate_record.id. Corrected classifier to accept either exact source, reject inconsistent ID.
- #74757: retry SUCCESS, exact same Lead ID, verified status 200. #74758: changed payload using same request ID, verified status 409 REQUEST_ID_CONFLICT. No real data or Telegram publication.
- Master Lifecycle #74730: n8n Zoho OAuth SUCCESS, matching ID, metadata receipt readback, DUPLICATE_STOPPED, no production activation.
- Owner requested cleanup: 5 confirmed synthetic Leads deleted, exact readback 2 real Leads (Viktor and Ludmila), Contacts empty.
- Local gateway targeted tests 24/24 PASS, n8n code tests 4/4 PASS, independent contract 13/13 PASS; full suite 3074 passed / 4 skipped, supplemental suites PASS; initial lint control-regex issue fixed, lint 0 errors/5 pre-existing warnings, build, typecheck, hygiene and diff check PASS. Full release CI not run; no new commit.

## Risks
New gateway is deliberately disabled. Need real approved privacy notice version, verified Webflow origin, dedicated Header Auth secret for server relay and matching production env, site challenge keys and independently confirmed edge rate limiting, exact n8n production URL readback and staged authenticated HTTP E2E. Turnstile is proposed, not configured or authorized here. Do not enable until all pass. Master Lifecycle new-application receipt CAS / workflow orchestration is M04–M05, not completed by duplicate-only QA. Existing legacy public Webflow contact cannot be assumed safely migrated; stage cutover/rollback explicitly. No use of private master data outside Zoho.

## Not touched
No merge, push, commit, SQL, VPS/Vercel deploy, published Webflow changes or published n8n change. No real profile change. Tested synthetic Leads removed as requested, evidence IDs historical only.

## Next step
Review exact patch, authorize commit/CI/merge/deployment disabled if desired. Set up dedicated relay/header binding and challenge/rate-limit layer with approval, wire disabled form to verified authenticated gateway and prove synthetic E2E (clean up test record), activate only after runtime QA; rollback by leaving feature off and preserve old active graph until deliberate cutover.

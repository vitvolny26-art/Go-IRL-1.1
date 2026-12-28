---
title: SOCIAL020 lifetime master prepared-feed consent and notice
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---

# SOCIAL020 — бессрочное продвижение мастеров

## Task
At 23:05 Prague the owner selected indefinite master feed consent until withdrawal or unpublishing, then clarified the same again. At 23:07 asked why the bot cannot notify. Actual prior Viktor request 3b716af7-2c76-4bc1-a14f-4529999ba8fa was accepted at 22:04:22 UTC for the old 14-day scope; it cannot be extended silently. Base main 8b07402; source commit not created. Distinct new consent only.

## Findings and changes
- Request response window remains 7 days; once separately accepted, lifetime version has no expiry. Supersede old timed receipt without editing its terms or acceptance timestamp. Old client/RPC cannot approve lifetime terms. Only authenticated exact current owner, original image and caption, verified owner evidence, current catalog and explicit checkbox. Six languages. Disable new legacy 4-placement master enrollment while preserving existing records and nonmaster categories.
- If cabinet is disabled/unpublished, archived or ownership changes, permanently terminate lifetime consent. Withdrawal terminates associated campaign. A materially changed published service/catalog invalidates exact campaign evidence. Reopening does not revive consent, and requires a fresh request. Existing scheduled prepared reconciliation cancels unsent feed rows and makes existing posts immediately due for removal; actual Meta deletion and absence readback required; if provider denies deletion, report needs_review rather than false success. No Stories, no publication in this patch.
- Moderator enrollment RPC requires exact active lifetime consent, SHA of original media and caption, real superadmin and explicit rights verification. Creates only manual prepared-feed campaign + rights (no provider posts). Existing finite timestamp relay compatibility sentinel is private/internal and never shown as deadline; source dateTime 'do odvolání'. Lifetime source contains exact owner caption SHA; application and DB queue checks reject altered caption and any Story placement. Existing event/cinema/offer expiry preserved. New n8n prepared review TTL separate from publication lifetime: two node expressions change, old rows retain fallback. n8n active graph not yet modified.
- Reuse canonical notification outbox with a distinct `services.promotion_consent_requested` kind, private Telegram only for current owner with active opted-in primary Telegram route. Deduplicated by exact request ID; links to `/beauty/workspace`, translated prompt. Cancel unsent notice when owner already decides or closes request; provider failures must be visible. PROD read-only verified Viktor's primary Telegram route configured, ready, granted, healthy, identity active. No actual notice sent in this draft.

## Checks
Local PostgreSQL/PGlite 23/23, including previous 14-day evidence unchanged, explicit new acceptance, no expiry after 30 days, notification only for opted-in owner, duplicate prevention, old-client and foreign-owner refusal, moderator rights, exact asset/caption, no Stories, withdrawal and unpublish/reopen lifecycle, relay due on termination. Existing full pnpm test 2942 pass, 4 skipped, supplemental checks; two new n8n node fixture checks PASS, TypeScript, lint/build PASS (only existing warnings). Actual TEST project: namespace-only isolated PostgreSQL with exact predecessor SOCIAL019, real predecessor auth and superadmin/owner evidence, 20 lifetime assertions plus predecessor setup PASS, rollback readback fixture schemas/real table absent. First pass exposed same-transaction request-order tie; fixed priority of active record, repeated PASS. PROD SQL, commit/push/PR/merge/deployment and production n8n changes pending at this report snapshot.

## Risks / next step
User must explicitly authorize exact code/TEST SQL/release/PROD SQL and bounded n8n two-expression patch plus one new Viktor request with Telegram notice. Snapshot workflow, verify separate review deadline and production capability; do not publish or auto-approve. Await Viktor’s fresh lifetime consent, then moderator verification and stage through existing publisher. If Meta returns deletion denial, manual removal and readback remain necessary. Historic finite consent must not be used as indefinite authority.

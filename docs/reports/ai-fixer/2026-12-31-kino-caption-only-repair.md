---
title: KinoAfishi — caption-only repair (TEST)
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-31
next_review: 2027-01-06
---

# Task
Repair five existing long cinema photo captions via the original GO IRL bot, without creating, deleting or replacing messages, changing media or writing to production. This adds an explicit action to the existing Edge function, not another endpoint or workflow.

## Evidence ledger
| Claim | Evidence | Scope |
|---|---|---|
| Five target rows remain active, non-deleted, with exact unchanged old captions and existing ledger | PROD read-only join of city_posters_events, city_posters_event_translations and city_posters_telegram_publications; exact messages 192/193/197/198/199 | Olomouc week 2026-12-31..2027-01-13 |
| Existing publisher originally replaces recent photos rather than editing only a caption | GH:supabase/functions/telegramEventSupergroup/cityPostersPublication.ts@3ba0551d9e4ffc1eaa8846e1ced08cacc1609c69; public widget t.me/GoIRL_Olomouc/192 identifies GOirl_bot | Exact same existing photo message repair |
| Actual Deno Edge handler accepts the complete five exact scoped requests with mocked dependencies | Deno 2.9.10, local npm mapping same Supabase v2.108.2, no network permission, synthetic service-role and bot tokens; 403 with zero calls; five observe+edit mocked PASS | Actual index.ts; no remote production or TEST mutation |
| No retry, send or delete fallback; mismatched auth/scope/ledger/bot/receipt rejected | 68/68 targeted synthetic tests and 5/5 exact fixture tests, full pnpm suite 3294 passed, 4 skipped, auxiliary suites PASS | Uncommitted candidate based on PR #1828 head 3ba0551 |

## Changes
- Existing telegramEventSupergroup recognizes explicit repair_cinema_telegram_caption, protected by existing exact service-role gate; requires mode observe/edit.
- Strict event UUID, current city/route/topic, old metadata caption, translation title, exact tracked message/chat, language and ledger timestamp, active publication/expiry/non-deletion, original bot identity from getMe and admin membership. Rejects non-film events, stale ledger and wrong bot before edit.
- The approved synopsis alone can change; exact title and date footer maintained; synopsis <=250, caption <=350.
- Observe checks target and bot only. Edit sends one editMessageCaption request using canonical keyboard (details/plan/share); verifies exact returned message/chat/bot/caption/photo/keyboard and unchanged ledger/metadata. No send, media edit, delete, or database write, and no automatic retry after uncertain provider result, including not-modified.
- Current live overrides remain untouched; normal formatter prevents future long captions. To retain editorial copies in future carry refreshes, separately approve updating only the five Telegram-only metadata overrides, with exact compare-and-swap readback. Full catalog descriptions stay unchanged.

## Checks
Base PR #1828 head 3ba0551, tree ba373ee. Target tests 68/68; isolated exact five mock TEST 5/5; actual Deno Edge handler 403/no calls and five observe+edit mock PASS. repo:check, lint (0 errors, 8 existing warnings), typecheck, build, complete tests (3294 Vitest passed / 4 skipped + auxiliary suites), git diff --check PASS.
Deno full native check blocked by esm.sh unavailable. With same-version npm import map local type-check reports 34 pre-existing errors on both unchanged base and candidate; no new error messages. Actual handler runtime replay used the local import map and --no-check / --sloppy-imports, no network permission. This is not a hosted Edge deployment. Existing TEST Supabase has no telegramEventSupergroup; no new function was created.

## Risks / next step
Confirm commit/push/update Ready PR #1828 and CI. Then separately approve merge / PROD Edge deploy of exact verified function; before editing, observe only, verify the five actual existing public captions, host & canonical keyboards. Edit one at a time; stop on mismatch or uncertain result; independent live readback 5/5. No workflow activation or new publication.
Commit: not created for this patch.

## Release authorization
Owner approved complete release after exact CI: commit, push, Ready PR update, merge, VPS/Vercel, existing PROD Edge and exact five caption edits/readback. Existing deployed Edge is v132 pinned at 723f4e2 release branch; preserve its unrelated behavior rather than replacing it with a divergent main monolith.

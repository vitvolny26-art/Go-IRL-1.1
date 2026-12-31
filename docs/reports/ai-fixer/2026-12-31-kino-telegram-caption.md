---
title: KinoAfishi — compact Telegram film captions
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-31
next_review: 2027-01-06
---

# Task
Prevent overly long cinema Telegram captions while retaining full six-language catalog descriptions and approved screening/premiere dates. Prepare five existing post caption edits, not authorized for execution.

## Evidence ledger
| Claim | Evidence | Scope |
|---|---|---|
| Ten Olomouc films have published, non-deleted Telegram receipts | PROD read-only cinema_catalog_movies / city_posters_telegram_publications joined to city_posters_events, IDs 190–199; RUNTIME:xljdmpJVAnxbSwUn executions 82365/82366/82369 | 2026-12-31..2027-01-13, Olomouc |
| Caption override bypasses length validation | GH:supabase/functions/telegramEventSupergroup/cityPostersPublication.ts@85a5117 | Five current metadata telegram_text lengths: 982, 556, 618, 473, 696 |
| Film-only formatting and no-send rejection are verified using mocked service calls | Local regression suite 28/28, full local Vitest 3250 passed, 4 skipped, and all auxiliary suites passed | Uncommitted candidate on base 85a5117 |
| Five editorial captions are ready for owner review | Exact existing message IDs 192, 193, 197, 198, 199; local repair plan 832b1795ae3f18a91e0e5f732c90f5674de35f22bf1a24e791ba696eb7f59cf6 | 280, 216, 216, 205, 210 characters |

## Changes
- New pure caption formatter in api/_shared/cinema-telegram-caption.ts; max 250 UTF-16 units synopsis and 350 total, 1–2 sentences, word boundary fallback, short uppercase slogan skipped if plot follows, fail closed for missing synopsis or dates.
- Existing publisher calls formatter only for vertical=cinema and subcategory=movie. Other event kinds and button/ledger routing unchanged. No AI, API calls, new workflow, new endpoint, hard-coded film, date or city.
- src/cinemaTelegramCaption.test.ts exercises all six locales, old override, missing fields, long Unicode, buttons and actual publisher with mock database/Telegram for photo/text. Existing artwork and promotion contract tests retained.

## Checks
Base main 85a5117f3914e7b8f74419df2087730ae7b523aa.
pnpm install --frozen-lockfile PASS; repo:check PASS; lint PASS (0 errors, 8 warnings); typecheck PASS; build PASS (49/49 cinema ingestion); test PASS (3250 Vitest passed, 4 skipped; auxiliary suites PASS); targeted tests 28/28; git diff --check PASS.
No release CI or actual Edge deployment executed.

## Risks
Sentence extraction preserves source wording and does not guarantee a high-quality editorial synopsis. Short manually prepared copies are provided for five current posts. Need explicit owner approval, fresh source/receipt comparison, exact bot/markup verification and caption-only editing via editMessageCaption or text-only equivalent if needed. No resend or delete, keep message IDs and publication expiry. Update stored Telegram-only override only with separate PROD data approval so later carry refresh preserves edits. Full site translations unchanged.

## Not touched
No commit, push, PR, merge, VPS/Vercel, TEST/PROD Edge activation, SQL write, n8n mutation or actual Telegram edit/send/delete.

## Next step
Approve commit/push/Ready PR and CI. Then test Edge before separately authorized PROD Edge and exact five-message edit/readback. Commit: not created.

## Release preparation checkpoint
Fresh main f771b54c21573dab070b6f4c0dae0a649d0081a5; target publisher and dependencies unchanged from 85a5117. Re-ran repo:check, lint (0 errors, 8 warnings), typecheck, build and complete test suite (3250 Vitest passed, 4 skipped, all auxiliary suites PASS). Explicit owner approval: commit, push, Ready PR, CI and five caption-only edits. No merge or PROD Edge authorization.

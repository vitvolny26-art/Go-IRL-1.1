---
title: Master native Telegram share picker
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-28
---

## Task
User Android screenshot on production e0fa59e showed the application's preparing overlay above Telegram's native recipient picker, with the inline keyboard but no visible photo.

## Files inspected
CardShareAction, Telegram prepared share client and API, trusted Beauty artwork, event preview image route, inline photo builder and related tests.

## Findings
The application displayed its own modal for the entire native callback wait, and also treated cancellation/timeouts as a reason to open another share dialog. The JPEG existed: both public app and canonical Vercel returned the same 1080x900 JPEG (234534 bytes). Native preview of a URL-backed Telegram photo remains a device/provider check.

## Changes made
- Keep a single native recipient picker; disable re-entry during the operation, no second modal after user cancellation or timeout. Fallback accessible only when the native route cannot open.
- Send the persisted image via the public canonical Vercel JPEG endpoint, with an artwork-version cache key, photo title and description metadata; retain one native inline profile link.
- Fail closed for the Telegram-specific image endpoint if the stored card is missing; never replace it with a generic card.
- Added a genuine mocked API contract test, delayed native callback test and UX regression tests.

## Checks
Local repo check, lint (4 pre-existing warnings, 0 errors), typecheck, build, bundle budget and full test command PASS (2850 passed, 4 skipped). Mobile Chromium fixture with mocked native share: one call, no overlapping dialog, no second modal after cancellation. The phone's actual Telegram photo preview and delivery are not established by mocks.

## Risks
Telegram may still require cached photo file IDs rather than external JPEG fetch in the Android preview. If public media still does not render, use a designated private Telegram media-cache chat and a cached photo result, after owner authorization and configuration; do not upload images to unrelated chats.

## Not touched
No SQL, database records, authentication/security changes, bot token, settings, user accounts, or unrelated routes. No automatic send to recipient.

## Next step
Await explicit release approval; exact head CI, merge, VPS and canonical Vercel runtime checks, then native Android preview.

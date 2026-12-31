---
title: Agent Report
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-31
next_review: 2027-01-07
---

# Agent Report

## Task

Make join news and reminders reach people who linked Telegram, with their permission.

## Files inspected

- `supabase/functions/telegramEventSupergroup/communicationVerification.ts`, `index.ts`
- `api/communications/telegram-verification.ts`, `api/reminders/run.ts`
- `src/communications/*`, `src/components/PostEventInAppPortal.tsx`

## Findings

- 39 of 43 ready Telegram routes, one WhatsApp and two Messenger routes were marked ready without the right to send, in bulk on 2026-10-13. 41 of these 42 have no recorded consent.
- The bot refused to confirm such routes, and the API answered `ok` even when the bot could not write.
- Reminders and join news for past events stayed in the queue and would have been sent all at once after a confirmation.
- The app had no place to show news that a messenger could not deliver.

## Changes made

- Migration `20261231140000`: the 42 routes return to `candidate`, a constraint forbids `ready` without the right to send, sign-ins stop adding duplicate capabilities, and `go_irl_cancel_stale_event_messages` cancels old messages.
- The reminder worker cancels stale messages before it sends anything.
- The bot asks again for routes without the right to send. When the signed-in owner taps "Allow" in the app, one tap is enough; the bot first checks that it can write to the person.
- The API reports when the bot cannot write, and the app then offers to open the bot.
- A dismissible banner asks people with an upcoming event for permission, at most once in 14 days. It also shows approved, declined, changed and cancelled events that a messenger did not deliver.

## Checks

- Schema rebuild with route, constraint and stale message checks; unit tests; CI.

## Risks

- Nobody receives Telegram messages until they allow them. No bulk message is sent.
- The edge function must be deployed separately from the site. The new site works with the old function, but then a second confirmation in the bot is needed.

## Not touched

- Production data, until the owner approves the migration.
- Message texts, reminder times, joining an event.

## Next step

Apply the migration, deploy the edge function, release the site and confirm one route from a real phone.

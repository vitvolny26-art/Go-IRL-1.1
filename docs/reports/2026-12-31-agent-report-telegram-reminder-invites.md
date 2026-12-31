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

Invite people who join from a city group to allow reminders, and remind them in the group until they do.

## Files inspected

- `supabase/functions/telegramEventSupergroup/index.ts`, `legacy.ts`, `activityJoinCallbackBase.ts`
- `api/reminders/run.ts`

## Findings

- A bot cannot write first in private. Joining from a group does not open the bot, so these people never receive a reminder.
- An administrator bot can show a group message to one member at any time. Delivery and sound are not guaranteed by Telegram.

## Changes made

- After a join in a group the private answer offers a reminder. The button opens the bot, and Start is the permission.
- Three hours before the start, people without permission get a group message visible only to them. Each is sent at most once.
- A card shared from the app (inline message) gives the bot no chat, so no private answer or group reminder is possible there. The join tap opens the bot with Start instead, at most three times per person. Found when a real join got no invitation.
- The two worker cron calls wait 60 seconds instead of 10, because finished runs were reported as failures.
- The hints say "the button at the bottom", because the Start button has other names in some apps (seen on a phone: "Запустить бота").
- After three invitations only a small bell button stays. "Don't remind me" turns reminders off; news about cancelled or moved events stays on.
- The invitation says that the bot will open and Start must be pressed once. The service action `set_bot_descriptions` puts the same hint into the empty bot chat and returns the previous texts (`dry_run` only reads them).
- Table `telegram_reminder_settings` holds the audience: `nobody` (default), `testers`, `everyone`.

## Checks

- Schema rebuild with the full path in `smoke.sql`; unit tests; CI. The shared card path worked on a real Android phone; the group post path is not checked there yet.

## Risks

- The group message fails if the bot is not an administrator of the group. The failure is logged and nothing else changes.

## Not touched

- Production data, the deployed bot, message texts of existing notifications. A plain `/start` still grants nothing.

## Next step

Apply the migrations, release with audience `testers` and check on iPhone and Android.

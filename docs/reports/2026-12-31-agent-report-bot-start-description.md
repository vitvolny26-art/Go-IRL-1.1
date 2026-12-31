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

Explain the Start button in the empty bot chat, and record how the bot is released now.

## Files inspected

- `api/reminders/run.ts`, `api/_shared/city-posters-maintenance.ts`
- `supabase/functions/telegramEventSupergroup/telegramReminderInvite.ts`

## Findings

- The deployed bot can set the text (`set_bot_descriptions`), but only the server holds the key to call it.

## Changes made

- The reminder worker calls the bot once, saves the previous texts in `telegram_reminder_settings.bot_descriptions_previous` and never repeats it, so later manual edits stay.
- Bot version 130 in Supabase is one import of a pinned commit from branch `release/telegram-bot-reminder-invites`. That branch equals version 129 plus the reminder invitations. To change the bot, commit and pin the new commit.

## Checks

- Schema rebuild, unit tests, CI.

## Risks

- Everyone who opens the bot for the first time sees the text.

## Not touched

- The deployed bot function, message texts, reminder rules.

## Next step

Check the text in the empty chat on a real phone.

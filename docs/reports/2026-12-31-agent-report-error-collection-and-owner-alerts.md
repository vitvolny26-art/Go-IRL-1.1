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

Collect client errors, show a recovery screen instead of an empty page, and tell the owner in Telegram when background jobs keep failing.

## Files inspected

- `src/main.tsx`, `src/app-entry.ts`, `src/city-posters/entry.tsx`, `src/assistant/AssistantWidget.tsx`
- `api/reminders/run.ts`, `src/monitoring/operator-alert.ts`

## Findings

- No client error was recorded anywhere, and one failed component emptied the whole page.
- Operator alerts existed but were never sent: `messaging_operator_alert_state` was empty because `REMINDER_ALERT_TELEGRAM_CHAT_ID` was never configured.
- Scheduled jobs answer 200 even when a stage fails, so the scheduler history looked healthy during the master post failure.
- Guests and signed-in users could read `cinema_ingestion_health_v`, which runs with its owner's rights. No client uses it.

## Changes made

- `client_error_reports` stores hourly counters. `go_irl_report_client_error` cleans every field, stores no user identifier, accepts at most 100 different errors an hour and deletes rows after 30 days.
- The client reports crashed components, uncaught errors and unhandled rejections: each once, at most five per page. Lost connections and browser noise are ignored.
- `AppErrorBoundary` shows reload and home actions in six languages. Optional dialogs and widgets disappear on their own. A page opened before a release reloads once when its files are gone.
- The reminder worker reads `go_irl_operator_issues` every 15 minutes and alerts the owner after three equal failures in an hour or any crashed screen. The same alert repeats after six hours at the earliest.
- Without the environment variable, alerts go to the owner account that approves social posts.
- Access to `cinema_ingestion_health_v` is limited to the server.

## Checks

- Schema rebuild with cleaning, limit and privilege checks, unit tests, CI.

## Risks

- The worker sends the alerts, so it cannot report that it is down itself.
- Errors that the app catches and shows to the user are not reported.
- Database scans are not detected: rejected API calls are visible only in Supabase logs.

## Not touched

- n8n workflows, City Posters queue branch, cinema code.

## Follow-up after release

- Released as `e420598`. The marked test error produced the `client_errors` alert at 01:15 UTC on 2026-12-31.
- The first run also sent the older delivery alert. It counted 70 old messages as late although the bot may not write to their recipients. The check now counts only messages the worker can still deliver, and this alert also waits six hours.
- Eleven active people chose Telegram, but the bot has no permission to write to them, so join confirmations and reminders do not reach them. This is not fixed here.

## Next step

Decide how people without bot permission receive confirmations and reminders.

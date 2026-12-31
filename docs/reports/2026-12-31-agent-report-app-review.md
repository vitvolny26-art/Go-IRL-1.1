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

Read the application code, find bugs and fix them.

## Files inspected

- `src/store.ts`, `src/App.tsx`, `src/verticals/*`, `src/authSession.ts`, `src/supabase.ts`
- Event chat, Telegram chat, helper, reminder and weather components with their data access
- `src/telegramEventSupergroup.ts`, `src/activityShareCardPersistence.ts`, `api/communications`, `api/share`

## Findings

- A lost connection after a successful save was reported as a failure. A second attempt created a second event, or left the event just joined.
- When team invitations could not be delivered, the new event was deleted, but the form was already closed and nothing was said.
- "Today" was taken from UTC: for one or two hours after midnight filters, labels and date checks used yesterday.
- The event chat loaded the oldest hundred messages, so later ones never appeared. After a failed send the input disappeared.
- A failed weather request left "loading" forever and was never repeated. Unknown venue names had no forecast at all.
- Chat, Telegram chat, weather and reminder texts were Russian in every language.
- Every joined event card downloaded the whole chat every 20 seconds.

## Changes made

- Saved changes stay saved: refresh errors after a save are only logged, the own status is updated at once, a repeated join is recognised.
- The create form stays open until invitations are sent and explains why the event was not created.
- One local date helper everywhere. Newest hundred chat messages. Weather falls back to the city and is retried.
- `src/eventPanelsCopy.ts` holds the texts in six languages. Unread check once a minute, only for joined events.

## Checks

- Unit tests for each data fix, typecheck, build, CI.

## Risks

- Translations were not reviewed by native speakers.

## Not touched

- Cinema, city posters, helper (coach) screens, professional bookings, server and database.

## Next step

Translate the helper screens; review the professional booking screens.

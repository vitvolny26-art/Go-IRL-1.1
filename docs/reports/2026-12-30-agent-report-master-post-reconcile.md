---
title: Agent Report
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-30
next_review: 2027-01-06
---

# Agent Report

## Task

Repair the scheduled check of published master posts, run it hourly, and remove guest table privileges that are not needed.

## Files inspected

- `api/_shared/meta-social-relay.ts`, `api/_shared/meta-master-launch.ts`, `api/reminders/run.ts`
- `supabase/migrations/20261229154600_master001_published_feed_handoff.sql`
- `src/externalTelegramChatRepository.ts`, `src/components/ExternalTelegramChatPanel.tsx`

## Findings

- `int009_social_017_reconcile_prepared()` failed every 15 minutes: `service_role` could not execute `master001_retained_feed_is_current(uuid, text)`.
- The failure stopped the rest of the scheduled relay too: removal of expired event and offer posts, delayed publication and master launch preparation.
- 13 tables granted privileges to guests without any guest policy. They returned no rows.

## Changes made

- Migration `20261230180000` grants the missing execute right and revokes guest privileges on 12 tables. Guests keep read only on `activity_external_telegram_chats`, because the event page queries it and expects an empty result.
- Master posts are rechecked only by the first scheduled run of each hour. Expiry and publication still run every 15 minutes.
- The rebuild smoke test covers both privilege rules.

## Checks

- Rolled back run on production as `service_role`: 0 posts changed, 4 master posts stay published, 0 launch candidates.
- New schedule test, repository check, CI.

## Risks

- A withdrawn consent or changed master profile can take up to an hour, instead of 15 minutes, to start removal of the post.
- If the first run of an hour fails, the recheck waits for the next hour.

## Not touched

- Post content, Meta credentials, n8n workflows, scheduled jobs.

## Next step

Confirm in production logs that the relay finishes without a refused call.

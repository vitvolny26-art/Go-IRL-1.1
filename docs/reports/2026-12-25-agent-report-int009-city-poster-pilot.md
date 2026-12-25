---
title: INT009 Instagram city-poster pilot
owner: Automation Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-25
next_review: 2026-12-26
---

# Agent Report

## Task
Verify one existing public catalogue card and the owner-created public volleyball activity Sunday 27 December 18:00, PC Pískomil, 150 Kč, using the verified Instagram publisher. Base commit 2536261.

## Files inspected
api/admin/session.ts, api/_shared/social-publishing.ts, api/_shared/instagram-publisher.ts, api/_shared/telegram-share-city-posters.ts, src/admin/AdminIntegrationsPanel.tsx, city_posters_events, translations and occurrences.

## Findings
The existing social-publish-event accepts Activity IDs only and uses the legacy messaging token and account ID. The verified publisher is otherwise not wired to a public catalogue card. Current Czech public Olomouc exhibition Kvarky a škvarky has a verified Czech translation, valid occurrence through 2027-03-21 and first-party public JPEG. Owner created a public volleyball Activity 7fe44af4-a238-4e95-9abc-883d05cd5dff; existing public JPEG endpoint returned HTTP 200 image/jpeg 152942 bytes.

## Changes made
Local draft: existing admin session handler with explicit superadmin-only GET preview and POST confirmation, production-only fixed event and account. Exact content fingerprint, public and verified status, valid future expiration, trusted image and source URL. Atomic unique ledger claim before external API; never repeat on ambiguous timeout. Uses existing Instagram publisher, no new Vercel function. Separate explicit admin preview/publish UI. No external publication or production SQL.

## Owner-approved additive ledger SQL (not yet applied; see migration filename 20261225203103_int009_instagram_pilot_publications.sql)
```sql
create table public.int009_instagram_pilot_publications (
  event_id uuid primary key check (event_id in ('3bc82571-fad6-43eb-9420-c8ca4e76d903'::uuid, '7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid)),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  status text not null check (status in ('claimed','published','needs_review')),
  container_id text,
  media_id text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check (status <> 'published' or (container_id is not null and media_id is not null and published_at is not null))
);
alter table public.int009_instagram_pilot_publications enable row level security;
revoke all on table public.int009_instagram_pilot_publications from public, anon, authenticated;
grant select, insert, update on table public.int009_instagram_pilot_publications to service_role;
```

## Checks
Local exact-base typecheck PASS; 5 Vitest files / 47 tests PASS, targeted ESLint PASS, git diff --check PASS. No remote CI or publication until approved.

## Risks
Provider success followed by persistence failure leaves the claim locked for explicit reconciliation; no automatic retries. Fixed two-event pilot; no changes to regular AFISHI, Telegram, Messenger, WhatsApp or external-user permissions.

## Not touched
Production configuration, tokens, SQL, existing public cards, n8n activation, GitHub branches and deployments.

## Next step
Owner approval for migration/commit/push/PR and merge/deploy after CI as governed. Then UI preview and authorize exactly one public post. Read media ID and verify visible post. Generalized queue/automation is separate.

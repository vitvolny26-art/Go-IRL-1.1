# MASTER001 M09 — Telegram-native cabinet handoff (prepared)

Base main: 07d057d (07d057db1a9f60601b6db865470ac0c723c999b5). M08 retained exact already-published feed, and remains the foundation. This is a local candidate, not deployment evidence.

- Separate admin search/prepare path for active Telegram identity; exact name search is a locator only, not ownership proof. Bind canonical app user, immutable Telegram provider subject and identity UUID. Google and CRM candidate/email contracts remain unchanged.
- Recipient authenticates with signed Telegram Mini App JWT; only the selected account may accept. Link carries a request UUID, not a bearer token. No role change before existing superadmin final approval. Identity is rechecked on claim and final decision.
- For a previously published cabinet, separate exact feed/caption consent remains required; no fresh social campaign or Stories. Queue sends existing Telegram notification where route is configured; manual Mini App link is available where delivery is unavailable. Existing Google links remain valid.
- Nine isolated SQL scenarios cover exact identity, wrong session, prior raw-token route, delivery route mismatch, feed consent, idempotency, final recheck, retention 2/2, Google regression and permissions. No actual cabinet or social publication changed.
- Release gate: exact commit/PR, CI, application/VPS/Vercel and one authorized PROD migration, all after owner authorization. No new Edge function or n8n workflow. Runtime acceptance with intended master's verified account remains pending.

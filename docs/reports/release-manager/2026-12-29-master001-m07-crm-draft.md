# MASTER001 M07 — private draft preparation and owner confirmation

Tested base: 405f2d9 (M06 production PASS). Commit: not created. Do not apply TEST or PROD SQL, commit, push, merge, or deploy before explicit release approval.

## Flow
- Existing M06 exact request review -> one-click prepare metadata-only draft (request ID, Zoho Lead ID, public content hash, requested booking mode, admin ID and time).
- Search existing verified Google account. Server compares existing active Google identity email against the applicant's Zoho email inside the existing authenticated n8n selector. The email is retrieved only for matching, never returned to the browser or written to the M07 table. Exact active provider identity revision is checked again by SQL.
- Create a single unpublished platform-managed professional profile with approved intended-public display name, public area, professional text (source language only), services with exact numeric price/type/duration/buffer and working hours. No applicant email, phone, messaging contacts, exact address, portrait or portfolio URL is copied. The master may complete publication fields after approval.
- In the same transaction call existing targeted same-owner confirmation function; no role grant before actual owner acceptance and final superadmin decision. Existing notifications and owner claim link; no new parallel claim state machine. Idempotent retry returns existing profile and transfer without creating a token or duplicate. Existing directory can revoke/reissue if needed.
- Allow explicitly empty contact/exact address only in unpublished drafts; keep previous published constraints. Imported draft publication guard requires existing genuine owner confirmation and master management. No booking or social campaign is created.
- Current production schema supports only manual and automatic booking, not call_only; the actual booking/dispatch RPCs also lack call-only guards. Call-only can be prepared as metadata but provisioning is explicitly blocked until the separate booking-contract drift is reconciled. Automatic requests are staged as manual, with explicit UI notice and requested mode preserved, until master connects Calendar. Only existing Olomouc and four supported categories allowed; no false fallback.

## Verification
- 14 isolated PostgreSQL-WASM checks using real existing claim/decision functions, no production connection: access/RLS, immutable source/identity, metadata-only storage, atomic creation, actual two-party owner acceptance, no publication, price qualifier, exact weekdays and break, no campaign, repeat/other-recipient block.
- 26 target Vitest and 13 n8n node tests PASS, including M06 found-field regression and M07 positive/negative email match.
- TypeScript, repository hygiene, full Vitest 3107 passed, 4 skipped, lint 0 errors (5 existing warnings), build and mobile synthetic actual-app browser flow PASS.
- Browser simulation does not create live profiles or send notifications.
- n8n patch version locked to M06 active d4412270-6c6b-4c4a-b63c-8a853848a082; only GET field selection and redacted candidate proof mapping. Keep 19 nodes; no write, no new workflow, no execution retention. M06 live found-field allowlist correction included in repository.

## Release gate
TEST SQL first: verify actual TEST schema/functions or use isolated synthetic fixture, no real candidate. Commit only scoped files, exact green CI; apply additive PROD migration with no data backfill only after explicit approval and before frontend exposure; merge, verify VPS/Vercel exact artifact, activate bounded n8n selector after readback. Production M05 remains open, M06 unaffected. Verify technical draft status and M07 read/prepare in authorised test context, no real publication or transfer without verified target. QA fixture retained until end-to-end approval; don't fabricate a Google identity or send a test notice to a real master. If a valid synthetic account is unavailable, production handoff remains unproven.

Roadmap and Evidence Ledger: existing MASTER001 Google Docs.

# MASTER001 M06 — verified Zoho application review

- Tested base: a8bb248 (GitHub main contents reconstructed from c773be5 plus exact changed blobs).
- Commit: not created. Release requires owner approval.
- M05 stays enabled. No changes to the intake webhook or production data.
- Existing GROOMING018 selector (9HaP8c7n6hcKJUIP) currently reads legacy Sheets. M06 adds explicit metadata-only list and exact read modes behind both existing server and workflow superadmin verification. The existing legacy branch remains.
- The n8n outbox is the identity authority: verified request ID paired with exact Zoho Lead ID. Conflicting or missing receipts fail closed. Only one authorized GET to Zoho for the selected lead; the Lead must match External_Request_ID and company. Return transient display/public profile review details, services, prices, duration, and schedule. No applicant email, phone, messenger contacts, full lead, or PII writes to Supabase/Sheets/n8n execution history.
- Reuse /api/admin/session; no new API function or database migration.
- Telegram uses m1-review-GOIRL-<uuid>; generic existing button opens the Masters tab and selects the only receipt when unambiguous. Legacy requests collapsed by default.
- M06 review is not consent or cabinet creation. Do not send the new GOIRL ID to the legacy RPC: approved_payload stores a snapshot and cannot satisfy the private CRM requirement. Future draft provisioning/claim is a separate acceptance boundary.
- Local QA: exact retained synthetic Lead independently read from Zoho and mapped hairdresser, Olomouc, 500 CZK/45 min, Monday–Friday 09:00–17:00, manual confirmation. New n8n and admin contract tests pass. Mocked local browser verifies actual Telegram navigation, review, same-request reload, and no CRM reads for ordinary admin. Typecheck/lint/build passed. Full test results recorded in Evidence Ledger.
- Deployment sequence: verify fresh main, create one approved commit, exact CI, merge, VPS and Vercel. Apply only the version-bound selector patch after approval; bind existing Zoho OAuth credential, retain no-save settings. No new workflows.
- Lifecycle active 903d5e6d-ef23-4fd1-a092-c5afa6ec91da vs editor draft e314ae88-13a6-42fa-b085-bacf98b5d635. Draft omits explicitly active 5-minute scheduler interval and several predicates. Never publish the draft as-is. Preserve draft history, restore/read back the verified active version (with exact schedule and claim guards), then patch only Telegram's GO IRL button and preserve its Zoho fallback. Activate only after diff validation.
- Production acceptance: same existing Request ID opens and displays exact review; unauthenticated/ordinary admin cannot retrieve it; repeat read returns one unchanged lead. Do not publish QA cabinet or send extra notifications. Preserve QA fixture until accepted. Rollback: previous exact selector/lifecycle versions and approved deployment; keep M05 intake open.
- Roadmap: https://docs.google.com/document/d/1AfgF9yeUFvb9pDsv2O_ylyyp1NUmC7Yzywh2ydbALzM/edit
- Evidence Ledger: https://docs.google.com/document/d/1GF7vFrP7spYSEneHnIiLcoOLdb-SFqFyH_JvhGDze7Q/edit

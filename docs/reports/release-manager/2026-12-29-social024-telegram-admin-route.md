# SOCIAL024 — MASTER001/SOCIAL022 private Telegram route and session guard

Base: production ff03ba8 (tree matches local 086f61c). No release action performed.
Production evidence: MASTER001 and SOCIAL022 enabled; administrator @vit_solo and linked Google account are active superadmin; the two master accounts remain professional. Admin notification 640 was sent before SOCIAL023, with /admin?beauty_transfer=... and no callback flag. Consent receipt 643 uses /admin. No new pending MASTER001 confirmations or flagged notifications at check time; cannot claim new real callback has run. Runtime Vercel denial log query returned no rows, so exact account/cause of user's web denial is not independently observed.

Bounded change: use fixed native Mini App launch intents for /admin and exact /admin?beauty_transfer=UUID as well as /beauty/workspace. Resolve before selecting protected route; only navigation, no authorization from start parameter. Existing new SOCIAL023 direct approve/reject buttons preserved. Admin session proceeds only with current successful initialization; stale provider or different Telegram identity cannot be used when Telegram initData is present. Fresh server role and signed token remain required. Do not elevate masters or alter ownership. Google-based targeted owner claim remains browser OAuth (verified required by existing Edge contract); no weakening. No SQL, Edge, n8n, notifications or providers changed.

Checks: targeted 23 PASS; typecheck/build PASS; lint 0 errors 5 pre-existing warnings. Full package PASS: 3043 Vitest passed, 4 skipped, all supplemental checks passed.
Rollback: revert exact release and normal protected VPS/Vercel delivery. No data migration.

# ADMIN — verified role badge
Base: production 2623230, exact content tree 04b7aedb04ece61e0b58853b8a2ff3445866a1d1. User reported Telegram Mini App admin opens, but no visible indication whether current session is admin or superadmin.
Change: replace ambiguous "Доступ подтверждён" badge with actual server-authorized role ("Администратор" or "Суперадминистратор"). Parse the same authorized /api/admin/session response; malformed, unknown or unauthorized role fails closed and never displays elevated badge. Keep existing secure session refresh and navigation; no database, role, credentials, permissions or bot changes. Narrow mobile layout wraps the badge and exit button.
Targeted 29 tests passed, including permitted roles, invalid payloads, and refreshed server role after 403.

Full package: 3050 Vitest PASS, 4 skipped, supplemental checks PASS; typecheck/build PASS, lint 0 errors 5 existing warnings, repo hygiene/diff PASS. No commit or release yet.

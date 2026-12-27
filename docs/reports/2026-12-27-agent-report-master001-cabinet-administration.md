# MASTER001 — Cabinet Administration

## Scope
This change extends the existing owner-transfer state machine rather than introducing a competing ownership workflow. The existing three collapsible panels from PR #1731 are preserved.

- Superadmin cabinet directory with actual owner, profession, publication/management status, linked identity hints, search and filters; mobile-compatible collapsible cards.
- Select a registered account with active Google identity. Issue a two-day, single-use, candidate-bound claim link. The selected candidate explicitly accepts after trusted Google authentication. The existing final superadmin approval changes ownership atomically. Pending requests can be revoked.
- Refuse stale revisions, other recipients, concurrent requests, existing cabinets, privileged candidates and cabinets with private activity, connected calendars or social campaign history. Preserve cabinet ID, slug, public assets and services.
- Disable/enable and reversible archive/restore, with explicit reasons. Hidden cabinets cannot be republished by the owner while disabled. Existing bookings are preserved; new bookings are not available. No hard delete and no account deletion.
- Scoped administrative audit history; ordinary roles cannot write or truncate the audit log.
- Reuse /api/admin/session; no new Vercel function.

## Evidence
Isolated PostgreSQL 17: 18/18, using existing transfer table and decision RPC, including exact selected candidate restriction, final approval, revoke/replay, expiry, concurrent requests, privacy conflicts and lifecycle.
Synthetic mobile Chromium: 6/6 (filter, lifecycle, cancellation, candidate selection, audit and session isolation). No actual transfer, disabling, archiving or booking was performed.
The TEST Supabase project does not have the old owner-transfer foundation; PostgreSQL fixtures exercise the migration on an isolated schema rather than altering unrelated TEST infrastructure.

The published Viktor cabinet is a read-only reference only. No actual ownership change performed. Permanent deletion and actual two-account physical confirmation remain separate from these local tests.

Fresh main advanced to `cfd7e5f` during QA. Its unrelated portrait exclusion commit introduced a literal backslash-n in TSX and used a workspace-only typed helper on the public portfolio. Minimal compatibility correction keeps the intended exclusion of the professional portrait from public work examples, without changing photos or profile data.

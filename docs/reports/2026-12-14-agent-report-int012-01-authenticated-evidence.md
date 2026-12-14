# INT012.01.03 DEV authenticated evidence adapter

## Task
Implement read-only GitHub evidence adapter, signed reviewer attestation, fresh pre-dispatch validation and transactional simulation.
## Changes
Pinned GET-only GitHub API reader, exact workflow/run/attempt/job/steps checks, Ed25519 reviewer allowlist, SQLite reservation and one-time simulated transition. Synthetic fixture tests only; no live credentials or deploy transport.
## Checks
CI pending at commit time.
## Risks
Reviewer key provisioning/revocation, authenticated requester identity, authoritative signed artifact provenance and actual GitHub environment approval are not integrated. Signature binds reviewer assertion, not independent artifact provenance. Latest run list and head checks are snapshots; remote changes after read remain possible. SQLite is local reference, not distributed lock. No production authorization or mutations.
## Next
Verify CI, then real read-only evidence and protected approval integration with separate authorization.

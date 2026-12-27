# MASTERS002-CRM Roadmap

## Privacy boundary

The master owns the client record. GO IRL stores only technical booking identifiers, service/slot/status, expiry and idempotency. Names, contacts, notes, photos and card contents stay on the master's device or personal CRM.

## Delivery stages

A. Audit and isolate legacy PII paths.
B. Technical booking dispatch contract and migration.
C. Local-only client vault and recovery/export.
D. Master cabinet: My Clients and My Bookings.
E. Personal Zoho OAuth adapter, direct browser sync, no shared credential.
F. Idempotent export/retry/disconnect and mobile QA.

## Current state

Technical dispatch migration is published on branch feat/masters002-crm-private-storage at commit 8589c964. Local contract/storage implementation is being transferred next. Legacy booking RPCs remain excluded from MASTERS002 until the migration and read path are fully verified.
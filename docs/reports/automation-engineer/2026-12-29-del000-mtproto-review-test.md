# DEL000 — MTProto review and backoff (TEST)
29 December 2026, base main `8111c75`. Commit not created; merge target main; deployment target none.
 
## Incident
Independent public Telegram checks: 37 expired open ledger entries, 25 present, 12 report Post not found. Prior scheduled run 52563300963: 6 initially absent, 4 present rejected with 403 MESSAGE_DELETE_FORBIDDEN, 0 deleted. Bot already has the Olomouc delete permission; Telegram's refusal is not assumed fixable by granting more rights. See [official channels.deleteMessages contract](https://core.telegram.org/method/channels.deleteMessages) and [Bot API deleteMessage limitations](https://core.telegram.org/bots/api#deletemessage).
 
## Bounded fix
- Exact one-element MTProto readback (explicit null or matching message ID); malformed/wrong identity never becomes absence. Initial absence goes to needs_review, not deleted; no deletion call. Structured 403 from the actual deletion stage goes to needs_review; read errors do not become deletion evidence.
- Exact 13-field CAS for every disposition; exact one-row return receipt required. Review clears MTProto-required and retry deadline but retains null deleted_at. Temporary errors get exponential delay 15–360 min and a total attempts ceiling of eight (including existing historical attempts). At ceiling needs_review; no infinite retry. The terminal prefix protects both new and live legacy Edge queues. Only present → acknowledged delete → explicit null readback may set deleted_at; a stale snapshot/invalid receipt cannot be marked deleted or reviewed.
- Keep machine-readable summary; review/deferred/conflicts are explicit non-green outcomes. Do not log raw provider errors.
- Existing read-only probe: main-only gate, protected production environment, exact workflow SHA, Deno pinned consistent with consumer, validated maximum 100, bounded query and strict message identity. No workflow dispatch or production change in this step.
 
## Evidence
- Full local repository gates typecheck/lint/build/test PASS; lint 0 errors/5 existing warnings, Vitest 3147 passed + 4 skipped, supplementary checks PASS. Targeted 31/31 PASS.
- Controlled Deno 2.9.10 actual consumer entrypoint with substituted Telegram and REST implementations, fixture.invalid, no network permission: 14/14 behavioral cases PASS (success, explicit absent, 403, retry, exhausted, still present, CAS miss, review CAS miss, stale, future, wrong chat, malformed, wrong message ID, read-stage 403). Simulated deletion only; no real Telegram API.
- Hosted TEST database: actual schema, check constraint and RLS confirmed. Isolated temporary fixture clone, 8 records; 5 initially eligible, 4 exact CAS changes (3 review, 1 deferred), refreshed snapshot unchanged, all three protected rows unchanged, zero false deleted, all 4 retain legacy terminal prefix. Independent TEST readback: temp absent, persistent ledger 0, anon/auth SELECT denied. No production SQL or test fixture survives.
- Real JSR dependency check is a separate CI gate. No production release, no Edge activation, no real physical deletions.
 
## Next gate
Owner approval for commit/push/Ready PR/CI; then separately approved merge and production release followed by exact protected read-only probe. Production Edge overlay remains prepared but must be checked anew; actual provider 403 requires independently authorized operator/owner action or a supported Telegram solution. Do not claim DEL000 functional PASS while pending/needs_review rows remain. No new workflow, schema, endpoint or service.

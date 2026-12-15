# INT004 — ChatGPT identity integration gate

Existing backend: supabase/functions/linkProviderIdentity/index.ts. Google and Facebook only; canonical GO IRL JWT and provider session are independently verified.

## DEV acceptance contract
- Establish trusted ChatGPT issuer, audience, immutable subject and server-side proof before enabling a provider.
- Existing account login must precede linking; never match email or display name alone.
- Bind short-lived single-use linking challenge to canonical user and verified provider subject; atomic consumption and uniqueness required.
- Conflicts fail closed; no automatic transfer or duplicate account creation.
- Preserve onboarding, deletion tombstones and existing provider bindings.
- Verify replay, expiry, wrong audience, wrong account, concurrent linking, unlink and recovery in isolated DEV.
- No migration, production deployment or provider enablement authorized.

Current blocker: trusted ChatGPT identity assertion and its verification contract not established. Do not extend provider allowlist until verified.

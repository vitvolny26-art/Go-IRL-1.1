# INT004 DEV Session Adapter

## Scope

- Role: GO IRL Release Engineer
- Repository: `vitvolny26-art/Go-IRL-1.1`
- Base branch: `main`
- Task branch: `dev/int002-mcp-reconcile`
- Pull request: #1645
- Merge target: GitHub `main`
- Deploy target: none

## Change

The DEV Preview now has a bounded bridge from a verified GO IRL bearer session to the browser consent cookie.

- verifies the signed session and canonical TEST account;
- never accepts a user ID from request input;
- issues a Secure, HttpOnly, SameSite=Lax, host-only cookie for five minutes;
- rejects cross-origin requests, bodies, query parameters and invalid sessions;
- clears the consent cookie through an explicit logout request;
- keeps every OAuth Preview route disabled until the registered client and redirect variables exist.

## Evidence

- Implementation commit: `c2edb5f6f29484a0b162d653bfa8c8719ad5716c`
- Diff-check fix: `7a21fc1755d60d37771d27624efcf4664b0d282a`
- PostgreSQL and browser OAuth run: `49043695072`
- OAuth tests: 10/10 PASS
- PostgreSQL concurrent redemption: PASS
- Preview deployment: `dpl_3sFAPhL1mcRc4qz9v6CSCEBkYYUo`
- Production deployment: not authorized and not performed

## Files

- `api/_shared/oauth-session-adapter-dev.ts`
- `api/_shared/oauth-session-adapter-dev.test.ts`
- `api/_shared/oauth-preview-dev.ts`
- `vercel.json`
- `tsconfig.api.json`
- `.github/workflows/int004-postgres.yml`

## Security and rollback

The adapter is gated to the exact DEV branch Preview and TEST project. It does not change RLS, SQL, production data, DNS or production configuration.

Rollback is a revert of the two commits above on the task branch. The current fail-closed behavior remains HTTP 404 when `INT004_CLIENT_ID` or `INT004_REDIRECT_URI` is absent.

## Open blockers

- registered `INT004_CLIENT_ID`;
- exact `INT004_REDIRECT_URI`;
- live issuance of the trusted GO IRL bearer session;
- TEST database TLS/runtime verification with the complete configuration;
- live ChatGPT consent and account-linking E2E.

# GROOMING014 — private full Google Calendar synchronization

Owner correction 27 Dec 13:00 Prague: three independent personal storage modes (Google Calendar, CRM, local/manual), not FreeBusy-only. This is the Google Calendar mode; it does not implement Zoho or change technical booking ownership.

Base: c6f6026. Commit not yet created.

## Implementation
- The browser's Google Identity Services token model requests the justified `calendar.events.owned` scope plus non-sensitive OpenID/e-mail for selected-account identification. Broader scope responses are rejected. The master sees the verified selected Google account before explicitly syncing. The short-lived token stays in browser memory; sign-out/account switch invalidates it. No Google refresh token is issued to or stored by GO IRL.
- The existing authenticated Edge endpoint returns the public OAuth client ID only to authorized, enabled masters. Unverified capability is test-allowlisted and default off. Existing JWT gateway verification remains true. The previous server booking-PII lookup, exchange, event writes and sync are removed, with an owner-scoped legacy disconnect retained. Read-only production preflight: 0 legacy Google connections, 0 event mappings, 0 automatic-confirmation cabinets, 0 dispatches.
- The account-scoped private inbox reads confirmed GO IRL technical dispatch and matching local handoff card; locally resolves service label. Sends private event title/name, contact, time and service directly to Google Calendar REST/CORS. No client card or access token traverses GO IRL backend. Google event visibility private; no invitations. The selected calendar owner controls its sharing and retention.
- Deterministic ID, private booking/master/version marker, metadata-only GET, If-Match writes and scoped cancellation. A conflict or another app's event is not overwritten. No free-text details in URL. Local sync status; optional periodic synchronization only while cabinet is open and token remains valid. A missing card/service is explicitly skipped. No unattended server sync while closed. External busy-only import/cross-calendar availability is independent; this patch does not change booking availability or claim that feature is implemented.
- Privacy policy revised CZ/EN/RU/UK, preserving Limited Use. No SQL change required. CRM and local modes unaffected.

## Evidence
- Local 13/13 calendar and UX unit assertions: correct exact scope, account verification, full local card payload, direct Google only, create/retry idempotence, update and deletion only for matched markers, missing/mismatched cards refused, scope change stops subsequent operations.
- Mocked actual Edge handler 6/6: invalid JWT, disabled default, allowlisted owner receives public ID only, non-master rejection, legacy disconnect required, legacy PII/write route disabled.
- Mobile Chromium sandbox 3/3: explicit account selection before write; synthetic full card reaches Google mock only; account change clears memory token, no credential in local/session storage. No real Google requests or real customer records in fixture.
- repo check, lint, typecheck, build PASS; full tests 2825 PASS + separate 5 PASS, 4 skipped.

## Deployment and actual acceptance still pending
Explicit owner release approval needed for commit/PR/CI, merge, Supabase Edge deployment, Vercel and VPS. Keep the feature disabled by default. No PROD SQL required. Verify the configured Google OAuth web-client Authorized JavaScript origin for https://go-irl.fun (do not widen origins or expose client secrets); enable only separately approved test account; demonstrate real consent and a synthetic confirmed appointment in that master's selected calendar, update, cancellation and no server PII. Submit revised policy/demo and AI evidence only after actual verification. General public access requires Google approval and separate configuration. Do not use the rejected FreeBusy-only draft.

---
title: INT004A DEV ChatGPT account link UI
owner: Integration Engineer
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---
# Agent Report
## Task
Add default-off DEV account linking UI.
## Files inspected
AccountSecuritySection, accountSecurity, authSession, googleWebAuth, Vite types and isolated regression workflow.
## Findings
Existing provider linking uses frontend bearer sessions; OpenAI DEV runtime expects independently verified HttpOnly cookie. The callback is not mounted.
## Changes made
Native same-origin POST, exact DEV alias gate, explicit string true flag, fresh existing session gate, six locales, static React render tests and existing account regression tests.
## Checks
Previous CI 49176789857 PASS 75/75. New isolated CI pending; full repository suite not run locally.
## Risks
UI is scaffolding only until cookie adapter and server route are mounted and official client registered. No linked status or transfer offered without server proof. Browser E2E pending. Feature flag absent is OFF.
## Not touched
No production, database, environment, DNS or secrets changes.
## Next step
Verify CI then implement canonical session bridge and server readiness/status contract before enabling flag.

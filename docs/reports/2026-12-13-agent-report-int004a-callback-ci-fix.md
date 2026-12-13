# INT004A callback CI lint correction

## Evidence
Exact 4d958beeb605e53a99d6a51c623bd9a8e1a1d14f, run 49171673316, job 151263688500: callback 6/6 and targeted tests 18/18 PASS, Typecheck PASS; Lint failed prefer-const at openai-callback-dev.test.ts:8:65. Build skipped. Three existing no-console warnings observed.
## Change
Declare immutable fixture subject const; no runtime changes. Follow-up CI pending.
## Scope
DEV only. No PROD merge, deploy, database changes or credentials. Real OAuth and durable transaction storage remain unverified.

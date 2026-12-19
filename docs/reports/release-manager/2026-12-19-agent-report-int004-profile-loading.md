---
title: INT004 profile loading presentation
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-26
---

# INT004 profile loading presentation

## Task
Do not display the guest identity or editable placeholders while the signed-in profile is loading. Base: faa8ba0.

## Files inspected
- `src/App.tsx`
- `src/profile/profileRepository.ts`
- `src/profile/supabaseProfileRepository.ts`

## Findings
Sign-in, sign-out and subsequent sign-in to a different existing profile succeeded in production. The stored identities and provider links remain distinct. The UI rendered its guest fallback during the authenticated load; the second profile showed its correct name after loading.

## Changes made
Keep the authenticated identity view in a loading state until the current repository has returned its own profile. Render an error when that read fails or finds no profile. Do not reuse a previous repository's result. Guest behavior, account switching and database policy remain unchanged. Disable Preview only for this branch.

## Checks
18 focused Vitest checks, targeted lint, typecheck and diff check passed for the candidate. Run full exact-head CI on this PR before merge.

## Risks
Check an authenticated cold profile load and a switch between existing profiles after any separately approved release. Do not use deletion as a post-deploy test.

## Not touched
No account deletion, linking, data, Edge, SQL, settings, or production deployment in the PR-opening step.

## Next step
Review exact-head CI, then obtain separate authorization for merge and production. Main currently triggers automatic VPS and Vercel delivery.

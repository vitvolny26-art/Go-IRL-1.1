---
title: "INT003: duplicate mobile Website/PWA sign-in controls"
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-14
next_review: 2026-12-15
---

# INT003 mobile web sign-in panel

## Task

Prevent the Google and Telegram guest sign-in controls on the canonical web
launcher from appearing twice and covering the first-row cards on small screens.
Baseline: GitHub main `7b8da89` (`7b8da8961f99c74e8267f96c0afe74feb4748a69`).

## Files inspected

`src/LaunchPage.tsx`, `src/components/AppHeader.tsx`, `src/styles.css`,
`src/guest-app-runtime.css`, `src/clientSurface.ts`, `src/launch-page.css`,
`src/guestAppRuntime.ts`, and `src/guestAppRuntime.css.test.ts`.

## Findings

The normal web launcher renders header and mobile copies of its guest actions.
Below 960 px, the common header style made the header copy visible while the
fixed mobile copy covered the cards. Without the patch at 360 px, the mobile
strip ended at y=198 and the cards started at y=108; four sign-in controls
were visible.

## Changes made

Below 960 px, hide the header auth slot only inside the web launcher. Keep
the mobile copy in document flow before the cards, with two equally sized
button columns and legal links. Keep desktop behavior unchanged. Add a CSS
regression test covering both scoped mobile rules.

## Checks

- `pnpm run repo:check`, `pnpm run lint`, `pnpm run typecheck`,
  `pnpm run build`, `pnpm run test`, and `git diff --check`: PASS.
- Main Vitest invocation: 2,382 passed, 3 skipped. Subsequent test stages passed.
- Built fixture in Chromium: 360, 390, 959, 960, and 1440 px passed.
  At 360 px only two controls remained, the auth strip ended at y=214,
  and the cards started at y=226. The Activities and Afisha cards were
  clickable. Desktop retained its header controls.
- 360 px A/B control: removing only the new CSS rule reproduced two copies
  and card overlap.
- 390 px authenticated fixture: profile and sign-out rendered; no guest
  controls were present. Google OAuth was not run live.
- The browser replay served local build assets and mock data only. It did
  not connect to production services.

## Risks

No physical Android device or already-installed PWA update was tested. Do not
increase the live INT003 readiness score based on this local change alone.

## Not touched

No auth, profile, Supabase, service worker, Telegram Mini App, ChatGPT Sites,
VPS, DNS, production configuration, or data changes. No commit, push, PR,
merge, or deployment at this checkpoint.

## Next step

After release authorization, use one bounded commit and PR against GitHub
main, require green exact-head CI and confirm no VPS deploy trigger. Verify
the approved Vercel artifact and recheck the mobile layout at production.

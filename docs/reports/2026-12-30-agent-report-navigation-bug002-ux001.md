---
title: Navigation BUG-002 / UX-001 local patch with BUG-001 regression
owner: AI Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-30
next_review: 2026-12-31
---

# Task
Owner approved a separate local patch and tests, 2026-12-30 21:42 CET.
Base: 71ffa25864b4b3d9efbac72f54408b086435686b (main). Commit: not created.
Do not overwrite the original AI Fixer Vercel Sandbox patch. No commit, push, PR, merge, or deploy was authorized.
Work performed from a separate clone; user was on web/Windows, verification on isolated Linux cloud.

## Files inspected
App.tsx, AppHeader.tsx, CityPostersPage.tsx, CityPostersEventCatalog.tsx,
CinemaPostersCatalog.tsx, OfferPresentation.tsx, OffersCatalog.tsx, main.tsx,
launchNavigation.ts, launchSurface.ts, telegram.ts, responsive/header CSS,
relevant existing tests. The original task and Active instructions were read in the previous audit.

## Findings
- Production Web/Site independently had 12/12 directed transitions each, but shared logo lacked Home caption; City Posters detail Back could leave the category or go to launcher.
- Event details used a fresh document navigation and guessed previous context from history.length; the page's header Back unconditionally went to launcher.
- Activity internal Header and Telegram handlers diverged; Offers detail had a separate independent route.
- The previous original patch is unavailable for inspection: Vercel sandbox stopped, snapshot exists, no accessible diff. It was not overwritten.

## Changes made
- Standard header: one native button for image, localized Home text and whitespace, 92×84 CSS px. Accessible name includes GO IRL and localized label to distinguish the domain-local bottom Home. Six requested labels. Existing distinct master workspace brand destination remains services, not mislabeled Home.
- City Posters: detail entry pushed into history with explicit in-app parent state. Back/Forward, close, direct-link fallback and category/tab preservation share one handler; no guessing from unrelated history length. Direct details keep city/attribution query parameters. City subcategory state survives Home→Browser Back.
- App: selected Activity is closed by shared internal/Telegram Back handler before launcher; Offers detail goes back to list, including direct entry fallback. Top-level Home preserves standard browser Back/Forward. Cinema overlays register existing priority-based Telegram Back callbacks.
- Added 12 tests (6 header language, 3 city history, 3 offers history); updated 3 existing source-contract assertions to follow the new explicit callbacks and moved types, without removing their scope.

## Checks
Exact working tree, Node v24.24.0, installed dependencies copied from matching frozen pnpm lock (not modified).
- pnpm run typecheck: PASS, exit 0.
- pnpm run lint: PASS, exit 0, 8 existing console warnings, no errors.
- pnpm run build: PASS, exit 0; cinema checks 49/49; existing Vite chunk warnings.
- pnpm run test: PASS, exit 0, Vitest 3181 passed / 4 skipped, 579 test files passed / 2 skipped; package's additional Node/Staff OS/Kino tests passed.
- Browser E2E: 49/49 PASS; actual built local app, Chromium 158, 1280×800 desktop / iPhone 13 Chromium emulation. All API responses routed to synthetic fixtures, no real account or data writes. Per surface 12/12 directed transitions, 6/6 Home labels, 6 additional navigation cases (including 4 direct routes + refresh), plus 1 Telegram BackButton mock hierarchy test.
- Home click logo, text, whitespace, target size and text clipping checks passed. Browser Back/Forward restores previous category after Home. City event detail close/Back/Forward keeps category, direct URL close stays inside City Posters; Offers Back/Forward list restoration.
- E2E development-server initial attempt hit Vite optimizer reload; discarded as tooling issue. Initial browser test wrongly selected hidden detail button and duplicate bottom Home labels; corrected selector to actual visible card and added unique accessible name, repeated final run. All final checks passed.
- git diff --check and independent patch application check: verified separately at packaging.

## Risks / scope of evidence
Local fixture checks are not a production or physical device certificate. Real Telegram Mini App, Telegram start_param/auth/session recovery, iOS Safari / Android Chrome physical, installed PWA and ChatGPT Site candidate build remain Not verified. No actual user session or master data used. Activity and service nested browser/system Back across all real subflows not proven; Activity internal and Telegram handler are code-reviewed, but browser history for state-only Activity cards and service profile portal was not redesigned. Cinema native Telegram overlay behavior uses the existing dispatcher, not a real Telegram test. Do not mark the overall task Completed before four-surface acceptance.
Visual screenshots: desktop and iPhone 13 Chromium; synthetic only; external production/API blocked during E2E.

## Not touched
Original AI Fixer patch, GitHub remote, production, Supabase/auth/RLS, Google Drive, n8n, Vercel deployments, ChatGPT Site publication. No dependency changes, no secrets.

## Next step
Transfer this independent candidate patch and evidence to AI Fixer for reconciliation against its original patch, then test native Telegram, physical mobile/PWA and ChatGPT Site candidate through an explicitly approved non-production path. Only take release actions following separate owner authorization and exact-head CI.

---
title: Web launcher and Services tile scale
owner: UX Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---

# Agent Report

## Task
After PR #1766 (production cf6a14d), owner requested larger desktop artwork tiles while preserving all four launcher cards above the fold.

## Files inspected
`src/desktop-web-polish.css`, `src/launch-page.css`, `src/category-cards.css`, `src/responsive-shell.css`, `src/App.tsx`, `src/desktop-web-polish.test.ts`.

## Findings
Previous width was tied to a 4:3 aspect ratio, leaving horizontal space unused on a short but wide screen. Services inherited a two-row height budget despite having only one row of three categories.

## Changes made
Desktop web only: two flexible launcher columns and bounded viewport-height rows; wider panoramic images, larger labels. Services category grid expands to three equal columns, with its own single-row height budget. Existing master profiles, metadata layout, navigation and phone breakpoints remain unchanged.

## Checks
Repository hygiene PASS. Full local test command PASS (2,856 Vitest tests, 4 skipped, plus script checks); lint PASS (4 existing warnings), typecheck PASS, build PASS, bundle budget PASS. Browser fixture verified six viewports, 960x500 through 1920x886 and 390x844: four launcher cards fit all desktop viewports and all three services cards fit, no horizontal overflow. At 1280x535: launcher 457x195 vs 260x195; all four bottom at 513; services 314x314. At 1440x720: launcher 528x287, services 349x349. Mobile dimensions remain 175x175 / 174x174. Screenshots reviewed. Live delivery not yet approved/verified.

## Risks
On short desktop windows the original imagery is center-cropped to a panoramic layout. Existing category label language and disabled placeholders are unchanged.

## Not touched
Database, auth, booking, Telegram, mobile styles, master templates, share and payment paths.

## Next step
Request exact release approval, and after green CI verify VPS/Vercel and live browser.

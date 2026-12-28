---
title: Desktop Web density and shared master profile
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-28
---

# Agent Report

## Task
Fit all four GO IRL launch-domain images on a desktop screen, align shared web sections and tabs, use one profile structure for Ludmyla and Viktor, and prioritize address width on master cards. User asked to inspect in Google-signed-in Vit$olo account in Brave.

## Files inspected
LaunchPage, app and City Posters entry points, shared navigation/header, responsive-shell, Services cards, Beauty public profile and typography/artwork styles, city config and local location rendering. Base main 3b90c2bb819cb37b2b8c076707f6db7f6bed9328.

## Findings
- In 1440x720 local baseline, domain grid bottom was 915 px, so two entrance cards were below the fold. Signed-in Brave actual CSS viewport 1280x535, Services For You cards were 280 px, address column 68 px; Ludmyla title wrapped awkwardly.
- Verified Google as current login in Vit$olo's profile; inspected both public profiles in that browser. Viktor lacked a real portrait and used a separate category cover with different proportions. The common profile component already existed but profession-specific CSS had diverged.
- Header guest auth slot could overlap city control; side navigation reserved unused 72 px for a rail without actual markup.

## Changes made
- Viewport-height-bound 4:3 home 2x2 grid, centered, capped at 320px per card in desktop web only.
- Consistent desktop header grid with dedicated auth/control columns; compact 200px navigation and shared content cap; category tiles and Afisha feed follow aligned desktop density. Preserve phone/Telegram layout selectors.
- Shared master/Activity compact metadata: 44px avatar column, content-sized date/price, flexible address; desktop masters feed width 320–400px. Common shared master profile 31% identity column with square portrait or existing profession illustration in same slot; consistent background/scrim and fact grid, no fake portrait. Preserve individual assets, service data, booking buttons and accent.
- Shared display-only location formatter removes city duplicate at delimited edges and normalizes to comma: Olomouc, Centrum (RU: Оломоуц, Centrum). Raw location is unchanged in DB, booking and map query.

## Checks
- Real signed-in pre-change Brave user interface observed: Vit$olo current Google login, Ludmyla + Viktor, actual 1280x535.
- Local Chromium 5 desktop viewport sizes: 960x500, 1280x535, 1366x768, 1440x720, 1920x886. All four cards visible; zero page horizontal overflow; zero auth/city overlap. 390x844 phone baseline remained two square columns, 175x175.
- Actual 1280x535 fixture home bottom 513px; profiles both columns 310/690px, square 269px, zero image-content overlap, six/four price rows retained. Services component fixture: card 384px; avatar 44px, date 51px, price 63px, address ~210px. Viktor label Оломоуц, Centrum.
- Local 16 navigation checks (Activities five, Services five, City Posters five, Offers shell one) no horizontal overflow, no sidebar/content or header overlap. Offers fixture has no production data, so real content is not verified by that fixture.
- Final local full suite 2856 passed, 4 skipped; repository check, lint (0 errors, 4 pre-existing warnings), typecheck, build and bundle passed. Native Telegram share flow not modified.

## Risks
Need post-release verification in same authenticated Brave account; fixture is not production auth. Real date/price and address values vary by locale, so flexible tracks retain readable wrapping. Long profile content naturally scrolls. Mobile/Telegram unchanged geometrically except display-only location normalization.

## Not touched
No SQL, Supabase rows, user roles, credentials, booking actions, workflow, social publication, or user content ownership. No production writes before owner approval.

## Next step
Explicit approval → commit/push/PR, exact CI, merge, VPS and canonical Vercel, verify real web with Google-sign-in session. Update roadmap evidence.

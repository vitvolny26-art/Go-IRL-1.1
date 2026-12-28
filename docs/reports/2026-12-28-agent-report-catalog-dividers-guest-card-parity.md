---
title: Catalog metadata dividers and guest card parity
owner: UX Fixer / QA
status: Draft
source_of_truth: false
last_review: 2026-12-28
next_review: 2026-12-29
---

# Agent Report

## Task
Owner screenshot showed gold lines overlapping price/address; requested exactly two vertical separators inside the Catalog footer and no enclosing table. Separately clarified guest examples must not be on either Home screen, must share actual 9:16 For You and square Catalog card styles, and have a separate sign-in panel beside them.

## Files inspected
`src/event-catalog-share-card.css`, `src/responsive-shell.css`, `src/desktop-web-polish.css`, `src/services/service-activity-card-overrides.css`, `src/services/ServiceActivityCard.tsx`, `src/services/ServicesClientViews.tsx`, `src/services/GuestServicesDemoCard.tsx`, `src/App.tsx`, `src/LaunchPage.tsx`.

## Findings
Catalog had obsolete fixed-pixel 71/179 and 67/163 gradient separators, plus repeated conflicting table borders and positional text offsets. Those fixed artwork lines no longer aligned with the responsive content tracks.

## Changes made
Removed obsolete catalog-specific metadata rules; consolidated real content-based grid into `service-catalog-meta.css`. Three cells: 48px logo, content-sized price (bounded), flexible address; only the price and address cells receive a left separator. No enclosing outline, background gradient, absolute icon positions or text transforms. Long labels wrap within their cell. Extracted `ServiceCardFace` from the existing card, keeping live callbacks and booking/share behavior. Guest uses the exact same face, inert buttons, synthetic content and TEST badge; 9:16 in For You, 1:1 in Catalog, registration panel adjacent on desktop and stacked on narrow screens. Both guest home screens no longer show an example. Real catalog remains gated before trusted sign-in; direct public master links unchanged.

## Checks
2,869 Vitest tests PASS, 4 skipped, script checks, repo hygiene, lint (0 errors, 4 existing warnings), typecheck, build, bundle and diff checks PASS. Local production-mode browser: 20 catalog card checks (4 professions × 5 viewport sizes 960/1280/1440/1920/390), zero text overlap with cell boundaries including long address and 'от 12000 CZK'; exactly two 1px vertical borders, no outer border or background image on footer. At 1280×535 actual fixture card width 314, cells 48/82/164. Guest desktop/mobile: both home screens no example, correct sheet and square aspect ratios, two real registration actions, disabled sample card controls, no real master names, no horizontal overflow. Visual screenshots inspected. No production changes yet.

## Risks
Narrow cards may wrap long address/price across lines, intentionally avoiding collisions rather than truncating. Existing live controls delegate to the same handlers; no backend changes. Direct share URLs remain public as previously agreed.

## Not touched
Database, auth, booking, owner permissions, share delivery, real master data, Activity/other domain layouts.

## Next step
Authorize one commit/PR, green exact-head CI, merge and VPS/Vercel, verify real production guest and signed-in catalog.

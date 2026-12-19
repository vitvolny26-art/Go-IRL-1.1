---
title: GROOMING026 P3 Template Editor Candidate
owner: Technical Lead
status: Candidate
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-20
---

# GROOMING026 P3 — template/editor candidate

## Scope

Added a bounded page-design contract with three curated templates, four curated palettes, ordered/hidden blocks, a mobile-first shared renderer, legacy normalization, and account-scoped CAS persistence through new RPC versions.

## Safety boundaries

- No arbitrary CSS, HTML, JavaScript, font URL, or external theme input.
- Unknown/hostile template values normalize to safe defaults.
- Empty optional blocks never render.
- Reordering and visibility use accessible buttons; no drag-only control.
- Existing profiles receive the default design.
- Save v5 falls back to v4/v3/v2/legacy when the new migration is absent.
- Server update remains owner-scoped and uses the existing expected revision gate.

## Verification

- Focused P3/model tests: 16/16 PASS.
- Full repository tests: 2,516 passed, 4 skipped.
- Repository hygiene PASS (2,466 tracked files).
- TypeScript PASS.
- ESLint PASS with three pre-existing unrelated warnings.
- Production build PASS.
- Bundle budget PASS (36 chunks).
- `git diff --check` PASS.

## Remaining acceptance

The exact candidate must pass PR CI and isolated TEST migration/readback. Browser acceptance must cover contrasting barber and nail designs at 320/375/390/768 px before merge or production migration.

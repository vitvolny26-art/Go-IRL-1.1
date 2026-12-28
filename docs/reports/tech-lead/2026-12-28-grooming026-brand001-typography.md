# GROOMING026 / BRAND001 — Typography — pre-commit review (2026-12-28)

Role: Tech Lead v1.1. Status: IN PROGRESS; full pre-commit gate BLOCKED. Base Commit: fa76a1a (fa76a1afd4c901f738868a9a8dc51d7a7c92cba4); candidate source tree 63bd47f47b5ea010a33fb08e9549cbe0c00d1425. No candidate commit yet.

## Scope
Independent title/description font selection, shared allowlist, legacy defaults/fingerprint stability, six-language UI, Canvas/SVG generation, versioned owner-scoped get/save RPC and bounded old-client compatibility. No public page, Activity, booking, RLS policy, infrastructure or production data changes. The new SQL file is repository-only; production migration requires separate authorization.

## Fix in this review
A shared title-size calculation bounds long custom-font names in Canvas and SVG; standard classic font sizing remains unchanged. Added regression for wide names. Source review confirms existing owner/service/path validations, SECURITY INVOKER, restricted RPC grants, primary-key conflict target and revision comparison. Legacy client writes to custom-font cards fail closed. No SQL runtime execution performed.

## Evidence
- Three exact candidate blobs copied from GitHub and verified by git hash-object: typography 13c2b64be0afb11528667e17e4104180575022ad, SVG dbfbc34b3d85667e37ad73092ded914f4c3ee751, Canvas acc30025be89bb7cd4bc17ef45df2e8fb1988ba1.
- Strict TypeScript compilation PASS with two minimal test-only dependent type stubs. 22/22 isolated Node checks PASS: legacy defaults, six font combinations, default SVG equivalence, legacy size thresholds, unsafe value fallback, six-language actual Sharp JPEG rasterization, default SVG dimensions, eight title-bound raster checks, two mocked Canvas checks. This is not a full app typecheck or browser test.
- Full pnpm checks unavailable: corepack pnpm --version fails with EAI_AGAIN registry.npmjs.org; lint/typecheck/build/test not run. No PostgreSQL test execution or two-account runtime acceptance. No candidate exact-head CI.
- Rebased source tree on PR #1768 main fa76a1a; no overlap between 14 candidate files and 12 upstream changed files. No removed files.
- Candidate source file/blob inventory:
  - api/_shared/beauty-share-card-svg.ts: dbfbc34b3d85667e37ad73092ded914f4c3ee751
  - api/_shared/beauty-share-typography.ts: 13c2b64be0afb11528667e17e4104180575022ad
  - api/_shared/telegram-event-card.ts: f568395e6849d2b7069c59853202cae36e10bd7b
  - src/beauty/BeautyShareCardEditor.tsx: c343a2a1f488e86027c2ae233aad2434a38b0517
  - src/beauty/BeautyVisualPolish.ux.test.ts: 65d510bfc977e00663351efb46f277792c797e5b
  - src/beauty/beauty-share-card-editor.css: fb0647f8b84891b7691352c1cc451c1c2757c526
  - src/beauty/beautySetupModel.ts: fc0ddfd7a032fba413bbadea64eb116ab57fea9c
  - src/beauty/beautyShareCardModel.ts: a10165fa5b462a16e16f559e4c0c0a9e1a66ed41
  - src/beauty/beautyShareCardPreview.ts: 6b3a3f6734555db66ce758610b53e6a538757603
  - src/beauty/beautyShareCardRepository.ts: dd25165b3371150082644eace45901000b10d161
  - src/beauty/beautyShareTitleCanvas.ts: acc30025be89bb7cd4bc17ef45df2e8fb1988ba1
  - src/beauty/beautyShareTypography.test.ts: ecaa9cf3867fd5fee5eabb2e6fd331869e56650b
  - src/beauty/beautyShareTypographyPersistence.ux.test.ts: 9e7ca84c4b6d89a83b4212d0c07cf08e8ceab65f
  - supabase/migrations/20261228120000_grooming026_brand001_typography.sql: 85255a167cfa70445f896fa344ed19ca18a1d123

## Gate
Owner approved repository-only SQL/RPC changes and conditional commit on successful preliminary verification, expressly no push, merge, deploy or production SQL. Do not treat isolated green as full pre-commit green. No commit/ref update. Next: restore full pnpm test environment or obtain explicit alternative GitHub-only verification authorization; independently authorize push/PR/CI. No semantic KB delta for current shipped product: uncommitted candidate only. Upon actual release reconcile KB01/02/03/05, KB99 and Services README against exact shipped commit. GROOMING026 remains in progress.

Current Control: https://docs.google.com/document/d/1Qr0EViYjVPrPE8_HXz4sHkdvZPHpQ-wNY8PqYO7VGF4/edit
Unified Roadmap: https://docs.google.com/document/d/1AfgF9yeUFvb9pDsv2O_ylyyp1NUmC7Yzywh2ydbALzM/edit
Integrated Roadmap: https://docs.google.com/document/d/10fBgw2kgqcohFIHQJGMyPgxJGA4eWcm-gh-v88fKJnQ/edit
ClickUp: https://app.clickup.com/t/1an0rtjpmqu

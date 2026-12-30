---
title: Agent Report
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-30
next_review: 2027-01-06
---

# Agent Report

## Task

Review and optimize the cinema ingestion code used for Olomouc, on a separate branch, without touching `main` or production.

## Files inspected

- `api/_shared/cinema-ingestion-worker.ts`, `scripts/cinema-ingestion-worker.ts`
- `api/_shared/cinema-adapters/*`
- `api/_shared/cinema-movie-enrichment.ts`, `cinema-movie-resolve.ts`, `cinema-capital-localization-*.ts`
- Related contract tests and cinema migrations

## Findings

- Title comparison kept only Latin letters. Cyrillic titles never matched, and titles such as "Мавка 2" and "Дюна 2" were both reduced to "2" and could be merged.
- A poster taken from a cinema website was never replaced by the TMDB original.
- Russian titles were configured for Moscow; the owner requires Kyiv or Kharkiv.
- One failed page made the whole source snapshot partial.
- Every screening was updated in staging with its own request.
- TMDB enrichment is not queued automatically. This is intentional and covered by contract tests, so it was left unchanged.

## Changes made

- Unicode-aware title keys in movie resolution and TMDB matching.
- TMDB originals replace cinema-site posters; curated posters stay protected.
- Russian localization market set to Kyiv, with migration `20261230160000_kino000m_ru_kyiv_localization_market.sql`. Existing Moscow rows stay valid.
- New `cinema-adapters/fetch-support.ts`: per-page retry for timeouts, network errors, 408, 429 and 5xx, plus shared bounded concurrency.
- Premiere, CineStar, Cinemax and Cinema City use the retry. Cinema City dates and Cinemax SK days load four at a time.
- Staging updates are grouped by outcome, up to 100 rows per request.

## Checks

- `pnpm run lint`: BLOCKED — package registry unavailable in the agent workspace
- `pnpm run build`: BLOCKED — package registry unavailable in the agent workspace
- `pnpm run test`: BLOCKED — package registry unavailable in the agent workspace
- `pnpm run typecheck`: BLOCKED — package registry unavailable in the agent workspace
- `node scripts/repo-check.cjs`: PASS
- Cinema tests were also run through a temporary local stand-in for Vitest. This does not replace CI.

## Risks

- The migration has not been executed against any database. Apply it before the new localization target writes rows.
- Movies already duplicated or merged by the old title comparison are not repaired.
- Live cinema websites were not contacted.

## Not touched

- `main`, production, the VPS worker, n8n workflows, secrets, auth and RLS.

## Next step

Review CI on the pull request, then move the Olomouc Cinemax collector from n8n into the repository adapter.

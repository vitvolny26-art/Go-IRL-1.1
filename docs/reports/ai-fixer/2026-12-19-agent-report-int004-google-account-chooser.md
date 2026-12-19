---
title: INT004 Google account chooser
owner: AI Fixer
status: Draft
source_of_truth: false
last_review: 2026-12-19
next_review: 2026-12-20
---

## Task

Fix normal Google login selecting the browser's existing Google account without presenting a choice.

## Files inspected

Exact main d92a514: webAuthFlow.ts, webAuthFlow.test.ts and googleWebAuth.ts. The existing Supabase client forwards the start request's queryParams to Google.

## Findings

Only Google identity transfer originally set prompt=select_account. Normal sign-in could reuse an existing Google session.

## Changes made

Use Google's standard prompt=select_account for normal sign-in, keeping the existing transfer behavior. Linking, Facebook, Telegram, redirect targets and the callback remain unchanged.

## Checks

22/22 targeted Vitest tests pass against verified source blobs, including default sign-in, linking and transfer. Git diff whitespace check passed. Full CI and the live provider UI have not been verified.

## Risks

The Google selector will appear on each explicit login. Do not test account deletion until the chosen identity is verified as disposable.

## Not touched

No commit, push, preview, deploy, provider settings, or account operation.

## Next step

Release only the website change after explicit approval and exact-head checks; validate two Google accounts from the same browser session.

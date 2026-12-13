---
title: GO IRL web account logout
owner: Release Manager
status: Draft
source_of_truth: false
last_review: 2026-12-13
next_review: 2026-12-20
---

## Task

Add an explicit logout action to the owned web profile. Keep the basic site open as a guest and leave external provider sessions alone.

## Files inspected

Profile view and panel, trusted GO IRL session storage, guest launch and ChatGPT Sites bootstrap.

## Findings

The existing account lifecycle helper was not wired to profile logout. Sites could silently start a new GO IRL session from the platform identity after clearing the browser session.

## Changes made

Show a localized action in profile and first onboarding only for authenticated web users. Clear the GO IRL trusted session, invalidate older copies on the same origin, and reload the guest home to discard in-memory data. On Sites, expire app-only cookies and suppress ambient ChatGPT bootstrap until an explicit ChatGPT sign-in. No Google, Telegram or ChatGPT account logout, schema change, or account unlink.

## Checks

Baseline: `5246653`. No release commit.

Local Chromium against the built app with isolated account fixtures checked logout from both the profile and onboarding, synchronization to a second tab, continued guest mode after refresh and a direct profile visit. The Sites fixture also checked app cookie removal, suppression of implicit sign-in and deliberate re-entry into the Google pilot. Remote CI and live acceptance still require approved release.

## Risks

This is browser/origin logout, not global token revocation or sign-out from other devices. The Telegram Mini App retains Telegram entry behavior.

## Next step

Release approval, exact-SHA CI and browser acceptance on the two production destinations.

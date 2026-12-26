---
title: GO IRL Master Cabinet Roadmap
owner: Product and Engineering
status: Active\ncurrent_block: Branch B2/F1 — Booking Modes + Google Calendar Gate
work_id: MASTER-CABINET-001
vertical_first: Massage
source_of_truth: true
---

# GO IRL Master Cabinet — implementation roadmap

## Product rule

Every master cabinet uses one canonical GO IRL profile. The profile is published to supported channels from GO IRL and is never independently edited in each channel.

A master controls how clients can book:

- `call_only`: phone or messages only;
- `semi_automatic`: client submits a request; the master confirms or rejects it;
- `automatic`: the system offers only verified free slots and creates a booking after the configured confirmation policy.

The default mode is `call_only`. Automatic booking is impossible without verified Google Calendar synchronization.

## Branch A — shared master domain

Goal: establish the common foundation for barber, manicure, massage and future specialists.

Scope:

- canonical master identity;
- profession and specialization registry;
- public slug;
- profile, services, prices, duration and buffer;
- portfolio and visual assets;
- location and contacts;
- multilingual content;
- publication state;
- owner-scoped access.

Done when:

- a master is represented once in GO IRL;
- the same model can render every supported profession;
- no channel owns a separate master copy;
- old Barber and Nails profiles remain compatible.

## Branch B — booking modes

Goal: let each master select the operational model.

Modes:

- call only;
- semi-automatic;
- automatic.

Rules:

- new profiles default to call only;
- semi-automatic requires services, durations, contacts and working hours;
- automatic additionally requires a verified Google Calendar connection;
- changing mode never deletes existing appointments;
- disabling a mode preserves history and changes only future intake.

Done when:

- the mode is selectable in the cabinet;
- invalid modes are rejected server-side;
- public pages show the correct booking action.

## Branch C — appointment domain

Goal: create the canonical booking and appointment lifecycle.

Entities:

- booking request;
- appointment;
- service snapshot;
- client contact;
- time block;
- cancellation;
- reschedule request;
- reminder;
- no-show.

Statuses:

`requested`, `pending_confirmation`, `confirmed`, `rejected`, `cancelled`, `completed`, `no_show`.

Done when:

- every appointment has one owner, client, service, time and status;
- service price and duration are snapshotted;
- confirmed double booking is impossible;
- the master can add an appointment manually.

## Branch D — master cabinet UX

Goal: provide one usable control panel.

Sections:

- profile;
- services and prices;
- schedule;
- booking mode;
- Google Calendar;
- appointments;
- clients;
- notifications;
- publication preview;
- channel synchronization.

Done when:

- a new master can complete setup without administrator help;
- incomplete configuration is shown as a checklist;
- dangerous actions require confirmation;
- mobile layout works for daily use.

## Branch E — public client page

Goal: create the client-facing booking flow.

Call-only flow:

- show contact actions;
- do not expose online slots.

Semi-automatic flow:

- choose service;
- choose date and time;
- enter name and contact;
- send request;
- show pending status;
- master confirms or rejects.

Automatic flow:

- show only free slots;
- create a provisional hold;
- re-check calendar;
- create appointment;
- send immediate confirmation.

Done when:

- client can book without GO IRL registration;
- the client receives an unambiguous status;
- every public action is mobile-first and accessible.

## Branch F — Google Calendar integration

Goal: make automatic booking safe.

Connection:

- OAuth with the master's real Google account;
- explicit calendar selection;
- verified connection state;
- revoke and reconnect;
- token health monitoring.

Sync policy:

- manual refresh;
- interval refresh;
- near-real-time refresh when supported.

Rules:

- GO IRL remains the canonical appointment database;
- Google Calendar contributes busy-time information and receives confirmed events;
- calendar errors block new automatic bookings rather than creating unsafe slots;
- disconnecting the calendar automatically downgrades future intake to semi-automatic or call-only, according to master choice.

Done when:

- busy Google events block matching slots;
- GO IRL appointments are written to Google Calendar;
- retries and token expiry are visible;
- automatic mode cannot run on an unverified calendar.

## Branch G — notifications and confirmation

Goal: keep master and client informed.

Channels:

- GO IRL in-app;
- Telegram;
- email;
- WhatsApp or Messenger later, subject to provider access and consent.

Events:

- new request;
- confirmed appointment;
- rejected request;
- cancellation;
- reschedule;
- reminder;
- calendar sync error.

Done when:

- delivery status is recorded;
- retry does not duplicate appointments;
- the client can identify the final source of truth.

## Branch H — master visuals and professional templates

Goal: give every profession a complete visual identity.

For massage:

- 4:3 main card;
- share card;
- 1:1 icon;
- optional 9:16 social asset;
- profile background;
- portfolio slots;
- massage-specific service presets;
- calm, trustworthy visual language.

For future professions:

- assets are registered through a profession template;
- no copied booking logic;
- no hard-coded profession-specific route.

Done when:

- Massage, Barber and Nails render through the same component system;
- every asset has a safe fallback;
- image cropping is correct for 4:3, share and square contexts.

## Branch I — distribution and synchronization

Goal: publish one GO IRL update to all approved channels.

Initial targets:

- GO IRL web;
- GO IRL Mini App;
- ChatGPT Site;
- city Telegram group;
- city Instagram;
- city Facebook.

Later targets:

- WhatsApp;
- other messenger channels.

Publication events:

- master created;
- profile updated;
- service or price changed;
- profile published;
- profile unpublished;
- master removed.

Rules:

- GO IRL is the source;
- each channel receives a normalized payload;
- failed channels are retried independently;
- a failure in Instagram must not roll back GO IRL;
- unpublished or expired profiles are removed from downstream channels where deletion is supported.

Done when:

- one publish action creates a traceable fan-out;
- each channel reports success, pending or failure;
- duplicate posts are prevented;
- the master page link is consistent across channels.

## Branch J — quality gates and final publication

Goal: release the first real massage cabinet safely.

Test layers:

- typecheck and unit tests;
- model migration tests;
- booking conflict tests;
- Google Calendar integration tests;
- mobile browser tests;
- notification delivery tests;
- channel fan-out tests;
- production smoke test.

Pilot sequence:

1. create massage profile with call-only mode;
2. add real services and contacts;
3. publish private preview;
4. verify public page;
5. test semi-automatic booking;
6. connect real Google Calendar;
7. test automatic booking with a controlled slot;
8. verify cancellation and rescheduling;
9. publish to GO IRL;
10. enable downstream channel synchronization;
11. monitor first real bookings.

Final acceptance:

- master can choose any valid booking mode;
- automatic mode is protected by verified calendar sync;
- client always sees the actual booking status;
- no confirmed double booking is possible;
- all channel publications are traceable;
- the massage cabinet is ready for real clients.

## Current implementation state\n\n### Active implementation block — B2/F1\n\nThe active block combines booking mode enforcement with the existing Google Calendar integration. The intended runtime contract is:\n\n1. A master chooses call-only, semi-automatic, or automatic.\n2. Automatic mode requires verified Google Calendar access.\n3. A background sync refreshes busy time every 60 minutes.\n4. A pre-booking check refreshes or validates the calendar immediately before automatic confirmation.\n5. Calendar failure blocks automatic confirmation and does not delete existing appointments.\n6. Semi-automatic intake remains available when automatic sync is unavailable.\n\n

- A: partial — shared Beauty workspace already exists; Massage specialization added.
- B: partial — booking mode model and UI selector added; server-side/persistence enforcement remains.
- C: partial — appointment lifecycle model, statuses, transitions and overlap guard added; persistence/RPC remains.
- D: partial — existing workspace settings are reused; booking and calendar screens remain.
- E: not started — public booking flow needs mode-aware rendering.
- F: not started — real Google OAuth and Calendar API integration required.
- G: partial — communication router foundation exists; booking event delivery remains.
- H: partial — Massage 4:3, share and square SVG assets added.
- I: not started for master publication fan-out.
- J: not started — full QA and production gate.

## Immediate next sequence

1. Complete the hourly scheduler against the existing Google Calendar backend.\n2. Add server-side validation for booking mode and automatic-mode guard.
2. Add Google Calendar connection screen and OAuth callback.
3. Add appointment tables and conflict-safe booking RPCs.
4. Build public mode-aware booking flow.
5. Add master appointment inbox.
6. Add notification events and reminders.
7. Add GO IRL channel fan-out for a newly published master.
8. Run the massage pilot and publish only after all gates pass.


## Release candidate

Massage cabinet foundation merged to main at `d50683346fe58b75f92affaa71ffad007250c297`; production deployment pending exact-main push CI.

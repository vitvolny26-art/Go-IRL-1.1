-- The hint above Start in the empty bot chat is set once by the reminder worker.
-- The previous texts are kept so they can be restored; later manual edits stay.
alter table public.telegram_reminder_settings
  add column bot_descriptions_previous jsonb,
  add column bot_descriptions_set_at timestamptz;

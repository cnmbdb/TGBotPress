BEGIN;
ALTER TABLE t_telegram_verification
  ADD COLUMN IF NOT EXISTS join_admission_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS join_mute_applied_at timestamptz,
  ADD COLUMN IF NOT EXISTS join_speech_state text;
COMMIT;

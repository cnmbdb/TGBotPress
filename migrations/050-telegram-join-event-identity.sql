BEGIN;
ALTER TABLE t_telegram_verification
  ADD COLUMN IF NOT EXISTS join_update_id bigint,
  ADD COLUMN IF NOT EXISTS join_event_at timestamptz,
  ADD COLUMN IF NOT EXISTS join_event_source text;
CREATE INDEX IF NOT EXISTS t_telegram_verification_join_lookup_idx
  ON t_telegram_verification(bot_rid,chat_id,user_id,rid DESC)
  WHERE verification_type IN ('join_member','join_request')
    AND status IN ('pending','processing','verified');
COMMIT;

ALTER TABLE t_telegram_bot_group ADD COLUMN IF NOT EXISTS groups_membership_event_at timestamptz;
ALTER TABLE t_platform_telegram_update ADD COLUMN IF NOT EXISTS groups_observed_at timestamptz;
CREATE INDEX IF NOT EXISTS t_platform_telegram_update_group_discovery_idx
 ON t_platform_telegram_update(received_at,rid)
 WHERE groups_observed_at IS NULL AND (
   update_body #>> '{message,chat,type}' IN ('group','supergroup')
   OR update_body #>> '{edited_message,chat,type}' IN ('group','supergroup')
   OR update_body #>> '{callback_query,message,chat,type}' IN ('group','supergroup')
   OR update_body #>> '{my_chat_member,chat,type}' IN ('group','supergroup')
   OR update_body #>> '{chat_member,chat,type}' IN ('group','supergroup')
   OR update_body #>> '{chat_join_request,chat,type}' IN ('group','supergroup')
 );
CREATE TABLE IF NOT EXISTS t_platform_group_discovery_exclusion (
 bot_rid integer NOT NULL,
 tg_groupid bigint NOT NULL,
 removed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(bot_rid,tg_groupid)
);

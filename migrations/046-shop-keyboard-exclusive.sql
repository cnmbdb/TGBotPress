BEGIN;

CREATE OR REPLACE FUNCTION platform_plugin_auto_targets(p_type text,p_bot bigint,p_rid bigint,p_name text,p_opt integer)
RETURNS text[] LANGUAGE plpgsql STABLE AS $$
DECLARE targets text[] := ARRAY[]::text[];
BEGIN
  IF p_type='command' THEN
    IF lower(COALESCE(p_name,'')) IN ('trx','z0') THEN RETURN ARRAY['transit']; END IF;
    IF lower(COALESCE(p_name,''))='buyenergy' THEN RETURN ARRAY['energy']; END IF;
    IF lower(COALESCE(p_name,''))='buypremium' THEN RETURN ARRAY['premium']; END IF;
    IF lower(COALESCE(p_name,'')) IN ('cloneproxy','clone_proxy') THEN RETURN ARRAY['cloneproxy']; END IF;
    RETURN targets;
  ELSIF p_type='keyreply' THEN
    IF p_opt IN (3,10,11) THEN RETURN ARRAY['energy']; END IF;
    IF p_opt=4 THEN RETURN ARRAY['premium']; END IF;
    IF p_opt=1 AND EXISTS (SELECT 1 FROM regexp_split_to_table(lower(COALESCE(p_name,'')), '[,，\r\n]+') word WHERE trim(word) IN ('/buypremium','buypremium')) THEN RETURN ARRAY['premium']; END IF;
    IF p_opt=6 THEN RETURN ARRAY['monitor']; END IF;
    IF p_opt=7 THEN RETURN ARRAY['shop']; END IF;
    IF p_opt=9 THEN RETURN ARRAY['transit']; END IF;
    IF p_opt=8 THEN RETURN ARRAY['transit','energy','premium']; END IF;
    IF p_opt=1 AND lower(COALESCE(p_name,'')) LIKE '%克隆/代理%' THEN RETURN ARRAY['cloneproxy']; END IF;
    RETURN targets;
  ELSIF p_type='keyboard' THEN
    IF EXISTS (SELECT 1 FROM t_telegram_bot_keyboard kb WHERE kb.rid=p_rid AND kb.keyboard_type=2 AND kb.inline_type=2 AND (kb.keyboard_value ~ '^buygoods[1-9][0-9]{0,9}_[1-9][0-9]{0,3}$' OR kb.keyboard_value ~ '^buygoodscdkey[1-9][0-9]{0,9}$' OR kb.keyboard_value ~ '^buygoodscdkeyconfirm(trx|usdt)[1-9][0-9]{0,9}$')) THEN RETURN ARRAY['shop']; END IF;
    IF trim(COALESCE(p_name,''))='购买会员' THEN RETURN ARRAY['premium']; END IF;
    IF lower(COALESCE(p_name,'')) LIKE '%克隆/代理%' THEN targets := array_append(targets,'cloneproxy'); END IF;
    IF trim(COALESCE(p_name,''))='开通会员' THEN targets := array_append(targets,'premium'); END IF;
    IF EXISTS (SELECT 1 FROM t_telegram_bot_keyboard kb WHERE kb.rid=p_rid AND kb.keyboard_type=2 AND kb.inline_type=2 AND (kb.keyboard_value ~* '^premium_[0-9a-f]{32}$' OR kb.keyboard_value ~ '^tgpremiumwalletpay_[1-9][0-9]{0,9}$' OR kb.keyboard_value IN ('cancelpremiumunpaid','重新选择套餐premium'))) THEN targets := array_append(targets,'premium'); END IF;
    RETURN ARRAY(SELECT DISTINCT x.plugin_id FROM (
      SELECT unnest(targets) AS plugin_id
      UNION SELECT unnest(platform_plugin_config_targets('keyreply',r.bot_rid,r.keyreply_rid,k.monitor_word,k.opt_type))
        FROM t_telegram_bot_keyreply_keyboard r JOIN t_telegram_bot_keyreply k ON k.rid=r.keyreply_rid WHERE r.keyboard_rid=p_rid
    ) x);
  ELSIF p_type='keyreply_keyboard' THEN
    RETURN ARRAY(SELECT DISTINCT x.plugin_id FROM (
      SELECT unnest(platform_plugin_config_targets('keyreply',r.bot_rid,r.keyreply_rid,k.monitor_word,k.opt_type)) AS plugin_id
        FROM t_telegram_bot_keyreply_keyboard r JOIN t_telegram_bot_keyreply k ON k.rid=r.keyreply_rid WHERE r.rid=p_rid AND r.bot_rid=p_bot
      UNION SELECT unnest(platform_plugin_config_targets('keyboard',0,kb.rid,kb.keyboard_name,NULL))
        FROM t_telegram_bot_keyreply_keyboard r JOIN t_telegram_bot_keyboard kb ON kb.rid=r.keyboard_rid WHERE r.rid=p_rid AND r.bot_rid=p_bot
    ) x);
  END IF;
  RETURN targets;
END $$;

-- A clone-proxy feature switch is per master bot. Keep the shared keyboard
-- definition visible in settings, but do not send linked buttons or replies
-- while that bot's clone-proxy feature is disabled.
CREATE OR REPLACE FUNCTION platform_plugin_config_effective(p_type text,p_bot bigint,p_rid bigint,p_name text,p_opt integer)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT cardinality(platform_plugin_config_targets(p_type,p_bot,p_rid,p_name,p_opt))=0
    OR EXISTS(
      SELECT 1
      FROM unnest(platform_plugin_config_targets(p_type,p_bot,p_rid,p_name,p_opt)) AS target(plugin_id)
      JOIN t_platform_plugin_lifecycle lifecycle ON lifecycle.plugin_id=target.plugin_id AND lifecycle.state='active'
      WHERE target.plugin_id<>'cloneproxy'
        OR p_type='keyboard'
        OR EXISTS(SELECT 1 FROM t_telegram_clone_proxy_config c WHERE c.master_bot_rid=p_bot AND c.is_enable=1)
    )
$$;

COMMIT;

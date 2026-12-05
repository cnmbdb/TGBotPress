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
    IF trim(COALESCE(p_name,''))='购买靓号' THEN RETURN ARRAY['shop']; END IF;
    IF EXISTS (SELECT 1 FROM t_telegram_bot_keyboard kb WHERE kb.rid=p_rid AND kb.keyboard_type=2 AND kb.inline_type=2 AND (kb.keyboard_value ~ '^buygoods[1-9][0-9]{0,9}_[1-9][0-9]{0,3}$' OR kb.keyboard_value ~ '^buygoodscdkey[1-9][0-9]{0,9}$' OR kb.keyboard_value ~ '^buygoodscdkeyconfirm(trx|usdt)[1-9][0-9]{0,9}$')) THEN RETURN ARRAY['shop']; END IF;
    IF trim(COALESCE(p_name,''))='购买会员' THEN RETURN ARRAY['premium']; END IF;
    IF lower(COALESCE(p_name,'')) LIKE '%克隆/代理%' THEN targets := array_append(targets,'cloneproxy'); END IF;
    IF trim(COALESCE(p_name,''))='开通会员' THEN targets := array_append(targets,'premium'); END IF;
    IF EXISTS (SELECT 1 FROM t_telegram_bot_keyboard kb WHERE kb.rid=p_rid AND kb.keyboard_type=2 AND kb.inline_type=2 AND (kb.keyboard_value ~* '^premium_[0-9a-f]{32}$' OR kb.keyboard_value ~ '^tgpremiumwalletpay_[1-9][0-9]{0,9}$' OR kb.keyboard_value IN ('cancelpremiumunpaid','重新选择套餐premium'))) THEN targets := array_append(targets,'premium'); END IF;
    IF (lower(COALESCE(p_name,'')) LIKE '%钱包%' AND (lower(COALESCE(p_name,'')) LIKE '%监控%' OR lower(COALESCE(p_name,'')) LIKE '%监听%'))
      OR EXISTS (
        SELECT 1 FROM t_telegram_bot_keyboard kb
        WHERE kb.rid=p_rid AND kb.keyboard_type=2 AND kb.inline_type=2
          AND (lower(kb.keyboard_value) LIKE 'monitorwallet%'
            OR lower(kb.keyboard_value) IN ('monitorddaddress','monitordeleteaddress','buywalletmonitor5','buywalletmonitor10','buywalletmonitor20','buywalletmonitor50','buywalletmonitor100','buywalletmonitor200'))
      ) THEN targets := array_append(targets,'monitor'); END IF;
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

COMMIT;

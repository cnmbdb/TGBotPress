const seedTable = 't_platform_energy_plugin_initialization'

async function seedOnce(client, seedKey, seed) {
  const alreadyInitialized = await client.query(`SELECT 1 FROM ${seedTable} WHERE seed_key=$1`, [seedKey])
  if (alreadyInitialized.rowCount) return false
  const count = await seed()
  await client.query(`INSERT INTO ${seedTable}(seed_key) VALUES($1) ON CONFLICT(seed_key) DO NOTHING`, [seedKey])
  return Number(count || 0)
}

/**
 * Add disabled, editable configuration rows for a new energy installation.
 * The host calls this after database migrations and before serving requests.
 * This intentionally never creates user, order, trade, payment, grant, wallet,
 * credential, or chain-activity records.
 */
export async function initializeEnergyPlugin(pool) {
  const client = await pool.connect()
  let inserted = 0
  try {
    await client.query('BEGIN')
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('tgbotpress:plugin-energy:initialization',0))")
    await client.query(`CREATE TABLE IF NOT EXISTS ${seedTable} (seed_key text PRIMARY KEY, completed_at timestamptz NOT NULL DEFAULT now())`)

    const lifecycle = await client.query("SELECT state FROM t_platform_plugin_lifecycle WHERE plugin_id='energy'")
    if (lifecycle.rows[0]?.state && lifecycle.rows[0].state !== 'active') {
      await client.query('COMMIT')
      return { skipped: true, reason: 'plugin_inactive', inserted: 0 }
    }

    inserted += Number(await seedOnce(client, 'platform:nl-api', async () => {
      const existing = await client.query('SELECT 1 FROM t_energy_platform LIMIT 1')
      if (existing.rowCount) return 0
      await client.query(`INSERT INTO t_energy_platform
        (poll_group,platform_name,status,platform_uid,platform_apikey,alert_platform_balance,comments,create_time)
        VALUES('A',7,1,NULL,NULL,0,'插件初始化配置；请填写 NL-API 用户名和密钥后再启用',now())`)
      return 1
    }))

    inserted += Number(await seedOnce(client, 'config:bind-a-send-n', async () => {
      const existing = await client.query('SELECT 1 FROM t_bind_a_send_n_config WHERE bot_rid IS NULL LIMIT 1')
      if (existing.rowCount) return 0
      const admin = await client.query('SELECT id FROM t_admin ORDER BY id LIMIT 1')
      if (!admin.rowCount) return 0
      await client.query(`INSERT INTO t_bind_a_send_n_config
        (bot_rid,is_enable,energy_per_send,activate_threshold,daily_limit,monthly_limit,n_addr_daily_limit,
         audit_threshold,audit_enabled,whitelist,blacklist,retry_count,create_by,create_time)
        VALUES(NULL,0,65000,0,9999,9999,9999,0,0,'','',3,$1,now())`, [admin.rows[0].id])
      return 1
    }))

    const bots = await client.query('SELECT rid FROM t_telegram_bot ORDER BY rid')
    for (const bot of bots.rows) {
      const botRid = Number(bot.rid)
      inserted += Number(await seedOnce(client, `bot:${botRid}`, async () => {
        const existing = await client.query('SELECT 1 FROM t_energy_platform_bot WHERE bot_rid=$1 LIMIT 1', [botRid])
        if (existing.rowCount) return 0
        await client.query(`INSERT INTO t_energy_platform_bot
          (bot_rid,poll_group,status,is_open_ai_trusteeship,is_open_bishu,comments,create_time)
          VALUES($1,'A',1,'N','N','插件初始化配置；未绑定钱包，未启用',now())`, [botRid])
        return 1
      }))

      inserted += Number(await seedOnce(client, `packages:${botRid}`, async () => {
        const existing = await client.query('SELECT 1 FROM t_energy_platform_package WHERE bot_rid=$1 LIMIT 1', [botRid])
        if (existing.rowCount) return 0
        await client.query(`INSERT INTO t_energy_platform_package
          (bot_rid,package_type,package_name,energy_amount,energy_day,trx_price,agent_trx_price,status,seq_sn,
           callback_data,show_notes,create_time)
          VALUES
          ($1,1,'65,000 能量 · 1 天',65000,1,0,0,1,0,$2,'',now()),
          ($1,1,'131,000 能量 · 3 天',131000,3,0,0,1,1,$3,'',now())`,
        [botRid, `energy_init_${botRid}_65k_1d`, `energy_init_${botRid}_131k_3d`])
        return 2
      }))
    }

    await client.query('COMMIT')
    return { skipped: false, inserted }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

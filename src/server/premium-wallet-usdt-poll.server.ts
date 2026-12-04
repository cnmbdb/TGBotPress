import type { Pool } from 'pg'
import { db } from './db.server'
import { premiumWalletConfigKeys, syncPremiumWalletUsdtTrades as syncPremiumPluginWalletTrades } from '@tgbotpress/plugin-premium/wallet-poll'
export { premiumWalletStartTimestamp } from '@tgbotpress/plugin-premium/wallet-poll'

type Database = Pick<Pool, 'query' | 'connect'>
type Logger = Pick<Console, 'error'>
type Fetcher = (input: string | URL, init?: RequestInit) => Promise<Response>
type Options = { pool?: Database; request?: Fetcher; logger?: Logger; enabled?: boolean; shouldContinue?: () => boolean; now?: () => Date }

async function getWalletApiKeys(pool: Database) {
  try {
    const result = await pool.query<{ config_val: unknown }>("SELECT config_val FROM t_sys_config WHERE config_key='trongrid_api_keys' ORDER BY rid")
    const keys = result.rows.flatMap(row => premiumWalletConfigKeys(row.config_val))
    if (keys.length) return keys
  } catch { /* legacy installations may not have the optional TronGrid config */ }
  return String(process.env.TRONGRID_API_KEYS ?? process.env.TRONGRID_API_KEY ?? '').split(/[\s,]+/).map(value => value.trim()).filter(Boolean)
}

export async function syncPremiumWalletUsdtTrades(options: Options = {}) {
  const pool = options.pool ?? db
  const enabled = options.enabled ?? process.env.PLATFORM_PREMIUM_WALLET_POLLING === 'true'
  const shouldContinue = options.shouldContinue ?? (() => true)
  if (!enabled || !shouldContinue()) {
    return syncPremiumPluginWalletTrades({ pool, request: options.request, logger: options.logger ?? console, enabled: false, shouldContinue, now: options.now, apiKeys: [] })
  }
  return syncPremiumPluginWalletTrades({
    pool,
    request: options.request,
    logger: options.logger ?? console,
    enabled,
    shouldContinue,
    now: options.now,
    apiKeys: await getWalletApiKeys(pool),
  })
}

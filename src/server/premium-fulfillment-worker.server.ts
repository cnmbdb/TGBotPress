import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Pool } from 'pg'
import { syncPremiumFulfillment as syncPremiumPluginFulfillment, type PremiumFulfillmentOptions } from '@tgbotpress/plugin-premium/fulfillment'
import { db } from './db.server'
import { decryptPlatformSecret } from './platform-secrets.server'

const execFileAsync = promisify(execFile)
type Database = Pick<Pool, 'query' | 'connect'>
type Logger = Pick<Console, 'info' | 'error'>
type Options = {
  pool?: Database
  fetcher?: typeof fetch
  logger?: Logger
  shouldContinue?: () => boolean
  enabled?: boolean
  allowTelegramStars?: boolean
  batchSize?: number
  runPayment?: PremiumFulfillmentOptions['runPayment']
  preflight?: PremiumFulfillmentOptions['preflight']
}

async function runTonPayment(amount: string, ref: string, months: number, mnemonic: string) {
  const binary = process.env.PLATFORM_TON_PAYMENT_BINARY || '/usr/local/bin/ton-payment'
  const env = {
    ...process.env,
    WalletMnemonic: mnemonic,
    TON_API_GATEWAY: process.env.TON_API_GATEWAY || 'https://tonapi.txsw.top',
    TON_API_GATEWAY_TOKEN: process.env.TON_API_GATEWAY_TOKEN || '',
  }
  const result = await execFileAsync(binary, [amount, ref, String(months), 'premium'], { env, timeout: 180_000, maxBuffer: 64 * 1024 })
  const output = `${result.stdout}\n${result.stderr}`
  const hash = /交易hash:\s*([^\s]+)/u.exec(output)?.[1]
  if (!output.includes('交易成功') || !hash) throw new Error('TON_RESULT_UNCONFIRMED')
  return hash
}

async function runTonPreflight(mnemonic: string) {
  const binary = process.env.PLATFORM_TON_PAYMENT_BINARY || '/usr/local/bin/ton-payment'
  try {
    await execFileAsync(binary, ['--check-gateway'], {
      env: { ...process.env, WalletMnemonic: mnemonic, TON_API_GATEWAY: process.env.TON_API_GATEWAY || 'https://tonapi.txsw.top', TON_API_GATEWAY_TOKEN: process.env.TON_API_GATEWAY_TOKEN || '' },
      timeout: 30_000,
      maxBuffer: 64 * 1024,
    })
    return true
  } catch { return false }
}

/** Keep host secrets and TON execution injected while the npm package owns fulfillment logic. */
export function syncPremiumFulfillment(options: Options = {}) {
  return syncPremiumPluginFulfillment({
    pool: options.pool ?? db,
    fetcher: options.fetcher,
    logger: options.logger ?? console,
    shouldContinue: options.shouldContinue,
    enabled: options.enabled ?? process.env.PLATFORM_PREMIUM_FULFILLMENT_ACTIONS === 'true',
    allowTelegramStars: options.allowTelegramStars ?? process.env.PLATFORM_PREMIUM_FULFILLMENT_ACTIONS === 'true',
    batchSize: options.batchSize,
    decryptSecret: value => value ? decryptPlatformSecret(value, 'premium-platform-secret') : '',
    runPayment: options.runPayment ?? runTonPayment,
    preflight: options.preflight ?? runTonPreflight,
  })
}

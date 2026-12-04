import type { Pool } from 'pg'
import { sendPremiumTelegramNotifications as sendPremiumPluginNotifications } from '@tgbotpress/plugin-premium/notifications'
import { db } from './db.server'
export { planPremiumNotices } from '@tgbotpress/plugin-premium/notifications'

type Database = Pick<Pool, 'query' | 'connect'>
type Logger = Pick<Console, 'error' | 'info'>
type Options = { pool?: Database; fetcher?: typeof fetch; logger?: Logger; shouldContinue?: () => boolean; enabled?: boolean }

export function sendPremiumTelegramNotifications(options: Options = {}) {
  return sendPremiumPluginNotifications({
    pool: options.pool ?? db,
    fetcher: options.fetcher,
    logger: options.logger ?? console,
    shouldContinue: options.shouldContinue,
    enabled: options.enabled ?? process.env.PLATFORM_TELEGRAM_ACTIONS === 'true',
  })
}

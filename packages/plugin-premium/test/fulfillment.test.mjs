import { test } from 'node:test'
import assert from 'node:assert/strict'
import { syncPremiumFulfillment } from '../src/fulfillment.js'

function starsFixture() {
  const statements = [], requests = []
  const order = { rid: 41, bot_rid: 7, premium_platform_rid: 18, recipient: null, premium_package_month: 3, fulfillment_method: 'telegram_stars', need_pay_stars: 1000, premium_tg_user_id: '123456789' }
  const platform = { rid: 18, platform_name: 3, bot_token: '12345:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnop' }
  const query = async (sql, values = []) => {
    statements.push({ sql, values })
    if (sql.includes('SELECT rid,bot_rid,premium_platform_rid,recipient,premium_package_month,fulfillment_method')) return { rows: [order], rowCount: 1 }
    if (sql.includes('SELECT p.rid,p.platform_name,b.bot_token')) return { rows: [platform], rowCount: 1 }
    if (sql.includes('SELECT state FROM t_platform_premium_payment')) return { rows: [], rowCount: 0 }
    if (sql.includes("UPDATE t_platform_premium_payment SET state='manual'")) return { rows: [], rowCount: 0 }
    if (sql.includes("UPDATE t_platform_premium_payment SET state='submitting'")) return { rows: [{ order_rid: order.rid }], rowCount: 1 }
    if (sql.includes("UPDATE t_platform_premium_payment SET state='succeeded'")) return { rows: [{ order_rid: order.rid }], rowCount: 1 }
    if (sql.includes('UPDATE t_premium_platform_order SET status=2')) return { rows: [{ rid: order.rid }], rowCount: 1 }
    if (sql.includes('DELETE FROM t_platform_premium_payment')) return { rows: [{ order_rid: order.rid }], rowCount: 1 }
    if (sql.includes("UPDATE t_premium_platform_order SET status=1,comments='履约任务已暂停")) return { rows: [{ rid: order.rid }], rowCount: 1 }
    return { rows: [], rowCount: 1 }
  }
  const pool = {
    async query(sql, values) {
      if (sql.includes('SELECT rid FROM t_premium_wallet_trade_list')) return { rows: [], rowCount: 0 }
      if (sql.includes('SELECT rid,bot_rid,premium_platform_rid,recipient,premium_package_month,fulfillment_method') && sql.includes('WHERE status=1')) return { rows: [order], rowCount: 1 }
      return query(sql, values)
    },
    async connect() { return { query, release() {} } },
  }
  const fetcher = async (input, init) => {
    const url = new URL(String(input)), method = url.pathname.split('/').at(-1)
    requests.push({ method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (method === 'getMyStarBalance') return Response.json({ ok: true, result: { amount: 2500 } })
    if (method === 'giftPremiumSubscription') return Response.json({ ok: true, result: true })
    throw new Error('unexpected_telegram_method')
  }
  return { pool, fetcher, requests, statements }
}

const options = f => ({
  enabled: true,
  allowTelegramStars: true,
  pool: f.pool,
  fetcher: f.fetcher,
  decryptSecret: value => value ?? '',
  preflight: async () => true,
  runPayment: async () => { throw new Error('TON must not run for Stars') },
  logger: { info() {}, error() {} },
})

test('paid Stars membership orders are fulfilled by the bot through the package task', async () => {
  const f = starsFixture()
  const result = await syncPremiumFulfillment(options(f))
  assert.deepEqual(result, { skipped: false, scanned: 1, matched: 0, succeeded: 1, failed: 0, manual: 0 })
  assert.deepEqual(f.requests, [
    { method: 'getMyStarBalance', body: undefined },
    { method: 'giftPremiumSubscription', body: { user_id: 123456789, month_count: 3, star_count: 1000, text: '会员订单 #41' } },
  ])
  assert.ok(f.statements.some(({ sql }) => sql.includes("state='succeeded'")))
})

test('stopping after claim releases an unstarted Stars order back to pending', async () => {
  const f = starsFixture()
  let checks = 0
  const result = await syncPremiumFulfillment({ ...options(f), shouldContinue: () => ++checks < 3 })
  assert.deepEqual(result, { skipped: false, scanned: 1, matched: 0, succeeded: 0, failed: 0, manual: 0 })
  assert.deepEqual(f.requests, [])
  assert.ok(f.statements.some(({ sql }) => sql.includes('DELETE FROM t_platform_premium_payment')))
  assert.ok(f.statements.some(({ sql }) => sql.includes("SET status=1,comments='履约任务已暂停")))
})

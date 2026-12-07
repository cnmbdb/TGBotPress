import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deliverTradeNotices } from '../src/notice-delivery.js'

test('a failed recipient is retried without repeating a successful recipient', async () => {
  const saved = new Map()
  const client = { async query(sql, args) {
    if (sql.startsWith('SELECT')) return { rows: saved.has(args[0]) ? [{ status: 'sent' }] : [] }
    saved.set(args[0], 'sent'); return { rows: [] }
  } }
  const notices = [{ chatId: 'unreachable' }, { chatId: 'reachable' }]
  const calls = []
  const params = { client, tradeId: 123, botRid: 1, direction: 'send', notices,
    send: async notice => { calls.push(notice.chatId); return notice.chatId === 'reachable' } }
  assert.deepEqual(await deliverTradeNotices(params), { sent: 1, failed: 1 })
  assert.deepEqual(await deliverTradeNotices(params), { sent: 0, failed: 1 })
  assert.deepEqual(calls, ['unreachable', 'reachable', 'unreachable'])
  params.send = async notice => { calls.push(notice.chatId); return true }
  assert.deepEqual(await deliverTradeNotices(params), { sent: 1, failed: 0 })
  assert.deepEqual(calls, ['unreachable', 'reachable', 'unreachable', 'unreachable'])
})

test('receipt identity includes order, direction and recipient', async () => {
  const keys = []
  const client = { async query(sql, args) { if (sql.startsWith('SELECT')) {keys.push(args[0]); return {rows: []}} return {rows: []} } }
  for (const [tradeId, direction, chatId] of [[1,'send','10'],[1,'receive','10'],[2,'send','10'],[1,'send','11']]) {
    await deliverTradeNotices({client, tradeId, botRid: 1, direction, notices: [{chatId}], send: async()=>true})
  }
  assert.equal(new Set(keys).size, 4)
})

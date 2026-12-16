import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createGroupApi } from '../../packages/plugin-groups/src/group-api.js'

const token = '123456:' + 'x'.repeat(30)
const chatId = -1001234567890
const origin = 'https://admin.example'
const payload = { action: 'import', botRid: 1, chat: String(chatId) }

test('group import checks bot membership and writes only authorized group records', async t => {
  const oldOrigin = process.env.PLATFORM_ORIGIN
  const oldActions = process.env.PLATFORM_TELEGRAM_ACTIONS
  process.env.PLATFORM_ORIGIN = origin
  process.env.PLATFORM_TELEGRAM_ACTIONS = 'true'
  t.after(() => {
    if (oldOrigin === undefined) delete process.env.PLATFORM_ORIGIN
    else process.env.PLATFORM_ORIGIN = oldOrigin
    if (oldActions === undefined) delete process.env.PLATFORM_TELEGRAM_ACTIONS
    else process.env.PLATFORM_TELEGRAM_ACTIONS = oldActions
  })
  const calls = [], sql = []
  let owner = true, chatType = 'supergroup', membership = { status: 'administrator' }, existing = false
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const method = new URL(url).pathname.split('/').at(-1)
    calls.push([method, JSON.parse(init.body)])
    assert.equal(init.redirect, 'error')
    if (method === 'getChat') return Response.json({ ok: true, result: { id: chatId, type: chatType, title: 'Fixture Group' } })
    assert.equal(method, 'getChatMember')
    return Response.json({ ok: true, result: membership })
  })
  const db = {
    query: async q => {
      assert.match(q, /SELECT bot_token/)
      return { rows: [{ bot_token: token }] }
    },
    connect: async () => ({
      query: async (q, args) => {
        sql.push([q, args])
        if (q.startsWith('SELECT rid ')) return { rows: existing ? [{ rid: 99 }] : [] }
        if (q.startsWith('INSERT INTO t_telegram_bot_group') || q.startsWith('UPDATE t_telegram_bot_group')) return { rows: [{ rid: 99 }] }
        return { rows: [] }
      },
      release() {},
    }),
  }
  const api = createGroupApi({
    db,
    identity: async () => ({ id: '12', name: 'Admin', roles: owner ? ['超级管理员'] : [], permissions: ['群组用户', '群组列表'], routes: [] }),
    can: () => false,
    run: handler => handler(),
  })
  const send = (body = payload, requestOrigin = origin) => api(new Request(origin+'/api/groups', {
    method: 'POST', headers: { origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))

  owner = false
  assert.equal((await send()).status, 403)
  owner = true
  assert.equal((await send(payload, 'https://other.example')).status, 403)
  assert.equal((await send({ ...payload, chat: 'https://t.me/+private-invite' })).status, 400)
  assert.equal((await send({ ...payload, chat: '-9999999999999999' })).status, 400)
  assert.equal(calls.length, 0)
  assert.equal(sql.length, 0)

  membership = { status: 'left' }
  assert.equal((await send()).status, 422)
  assert.deepEqual(calls.splice(0), [['getChat', { chat_id: chatId }], ['getChatMember', { chat_id: chatId, user_id: 123456 }]])
  assert.equal(sql.length, 0)
  chatType = 'channel'
  assert.equal((await send()).status, 422)
  assert.equal(calls.splice(0).length, 1)
  assert.equal(sql.length, 0)

  chatType = 'supergroup'
  membership = { status: 'administrator' }
  assert.equal((await send()).status, 200)
  assert.deepEqual(sql.find(([q]) => q.startsWith('INSERT INTO t_telegram_bot_group'))?.[1], [1, String(chatId), 'supergroup', '', 'Fixture Group', 'Y'])
  assert.deepEqual(sql.find(([q]) => q.startsWith('INSERT INTO t_platform_audit_log'))?.[1], ['12', 'groupuser.group.import', 99])
  assert.equal(sql.at(-1)[0], 'COMMIT')
  calls.length = 0
  sql.length = 0

  existing = true
  membership = { status: 'restricted', is_member: true }
  assert.equal((await send({ ...payload, chat: 'https://t.me/FixtureGroup' })).status, 200)
  assert.deepEqual(calls[0], ['getChat', { chat_id: '@FixtureGroup' }])
  assert.deepEqual(sql.find(([q]) => q.startsWith('UPDATE t_telegram_bot_group'))?.[1], [1, String(chatId), 'supergroup', '', 'Fixture Group', 'N', 99])
  assert.equal(sql.some(([q]) => q.startsWith('INSERT INTO t_telegram_bot_group')), false)
})

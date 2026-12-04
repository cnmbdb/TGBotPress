import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCloneProxyWriteGuard } from './lifecycle.server'

test('write guard checks lifecycle without holding a lock across the nested admin API', async () => {
  const statements: string[] = []
  let handlerCalled = false
  const identity = async () => ({ id: '1', name: 'admin', roles: ['超级管理员'], permissions: [], routes: [] })
  const guard = createCloneProxyWriteGuard({
    db: { query: async (sql: string) => { statements.push(sql); return { rows: [{ state: 'active' }], rowCount: 1 } } } as never,
    identity: identity as never,
    can: () => true,
    run: async handler => handler(),
  })
  const response = await guard(new Request('https://admin.test/api/cloneproxy', { method: 'POST' }), async () => {
    handlerCalled = true
    return Response.json({ ok: true })
  })
  assert.equal(response.status, 200)
  assert.equal(handlerCalled, true)
  assert.equal(statements.length, 1)
  assert.doesNotMatch(statements.join('\n'), /pg_advisory_lock/u)
})

test('write guard still rejects writes while the plugin is draining', async () => {
  let handlerCalled = false
  const guard = createCloneProxyWriteGuard({
    db: { query: async () => ({ rows: [{ state: 'draining' }], rowCount: 1 }) } as never,
    identity: async () => ({ id: '1', name: 'admin', roles: ['超级管理员'], permissions: [], routes: [] }),
    can: () => true,
    run: async handler => handler(),
  })
  const response = await guard(new Request('https://admin.test/api/cloneproxy', { method: 'POST' }), async () => {
    handlerCalled = true
    return Response.json({ ok: true })
  })
  assert.equal(response.status, 409)
  assert.equal(handlerCalled, false)
})

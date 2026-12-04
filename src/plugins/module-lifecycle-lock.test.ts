import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changeManagedPlugin, claimManagedPluginUpdate, runPluginTaskWithLease } from './module-lifecycle.server'

function fakePool(options: { state?: string } = {}) {
  const statements: string[] = []
  const state = options.state ?? 'active'
  const pool = {
    async query(sql: string) {
      statements.push(sql)
      return { rows: [], rowCount: 1 }
    },
    async connect() {
      return {
        async query(sql: string) {
          statements.push(sql)
          if (sql.includes('SELECT state') || sql.includes('SELECT state,')) return { rows: [{ state, disabled_at: null, enabled_at: null }], rowCount: 1 }
          if (sql.includes('INSERT INTO t_platform_plugin_execution')) return { rows: [{ owner: 'fixture-owner' }], rowCount: 1 }
          return { rows: [], rowCount: 1 }
        },
        release() {},
      }
    },
  }
  return { pool, statements }
}

test('plugin update and task lease checks share the lifecycle lock', async () => {
  const update = fakePool()
  const claimed = await claimManagedPluginUpdate(update.pool as never, 'monitor', 1, new Date())
  assert.equal(claimed.allowed, true)
  assert.ok(update.statements.some(sql => sql.includes('pg_advisory_xact_lock_shared')))
  await runPluginTaskWithLease('monitor', 'monitor-task', [], async () => 'done', update.pool as never)
  assert.equal(update.statements.filter(sql => sql.includes('pg_advisory_xact_lock_shared')).length, 2)
})

test('lifecycle transitions keep the exclusive lock to drain readers before changing state', async () => {
  const transition = fakePool()
  assert.equal(await changeManagedPlugin(transition.pool as never, 'monitor', 'disable'), 'draining')
  assert.ok(transition.statements.some(sql => sql.includes('pg_advisory_xact_lock(')))
  assert.equal(transition.statements.some(sql => sql.includes('pg_advisory_xact_lock_shared')), false)
})

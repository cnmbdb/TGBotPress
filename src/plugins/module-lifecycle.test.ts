import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changeManagedPlugin, runPluginTaskWithLease } from './module-lifecycle.server'

test('transit can be disabled while collection remains installed', async () => {
  let transitState = 'active'
  const statements: string[] = []
  const pool = {
    async connect() {
      return {
        async query(sql: string) {
          statements.push(sql)
          if (sql.includes('SELECT state FROM t_platform_plugin_lifecycle')) return { rows: [{ state: transitState }], rowCount: 1 }
          if (sql.includes("SET state='draining'")) transitState = 'draining'
          if (sql.includes('SET state=EXCLUDED.state')) transitState = 'draining'
          return { rows: [], rowCount: 1 }
        },
        release() {},
      }
    },
    async query() { return { rows: [], rowCount: 0 } },
  }

  assert.equal(await changeManagedPlugin(pool as never, 'transit', 'disable'), 'draining')
  assert.equal(transitState, 'draining')
  assert.equal(statements.some(sql => sql.includes('plugin_has_dependents') || sql.includes('ANY($1::text[])')), false)
})

function singleConnectionLeasePool() {
  let busy = false
  let inTransaction = false
  const leases = new Map<string, string>()
  const statements: string[] = []
  const pool = {
    async connect() {
      assert.equal(busy, false, 'single available pool connection is already in use')
      busy = true
      return {
        async query(sql: string, params: string[] = []) {
          statements.push(sql)
          if (sql === 'BEGIN') inTransaction = true
          if (sql === 'COMMIT' || sql === 'ROLLBACK') inTransaction = false
          if (sql.startsWith('INSERT INTO t_platform_plugin_execution')) {
            assert.equal(inTransaction, true)
            const key = params.slice(0, 2).join(':')
            if (leases.has(key)) return { rows: [], rowCount: 0 }
            leases.set(key, params[2])
            return { rows: [{ owner: params[2] }], rowCount: 1 }
          }
          return { rows: [], rowCount: 0 }
        },
        release() {
          assert.equal(inTransaction, false, 'transaction must be closed before releasing the connection')
          busy = false
        },
      }
    },
    async query(sql: string, params: string[] = []) {
      assert.equal(busy, false, 'pool query cannot acquire the sole connection')
      statements.push(sql)
      if (sql === 'SELECT 1') return { rows: [{ value: 1 }] }
      if (sql.startsWith('DELETE FROM t_platform_plugin_execution')) {
        assert.match(sql, /AND owner=\$3/)
        const key = params.slice(0, 2).join(':')
        if (leases.get(key) === params[2]) leases.delete(key)
      }
      return { rows: [] }
    },
  }
  return { pool, leases, statements }
}

test('a leased task and its cleanup can query a size-one connection pool', async () => {
  const { pool, leases } = singleConnectionLeasePool()
  const result = await runPluginTaskWithLease('energy', 'notify', [], async () => {
    assert.equal(leases.size, 1)
    return (await pool.query('SELECT 1')).rows[0]?.value
  }, pool as never)

  assert.equal(result, 1)
  assert.equal(leases.size, 0)
})

test('a running lease rejects overlapping work and cleans up after a callback fails', async () => {
  const { pool, leases, statements } = singleConnectionLeasePool()
  const failure = new Error('task failure')
  await assert.rejects(runPluginTaskWithLease('energy', 'notify', [], async () => {
    const duplicate = await runPluginTaskWithLease('energy', 'notify', [], async () => {
      assert.fail('an overlapping task must not run')
    }, pool as never)
    assert.deepEqual(duplicate, { skipped: true, reason: 'plugin_task_already_running' })
    assert.equal(leases.size, 1)
    await pool.query('SELECT 1')
    throw failure
  }, pool as never), error => error === failure)

  assert.equal(leases.size, 0)
  assert.equal(statements.includes('ROLLBACK'), false)
  assert.equal(await runPluginTaskWithLease('energy', 'notify', [], async () => 'retried', pool as never), 'retried')
  assert.equal(leases.size, 0)
})

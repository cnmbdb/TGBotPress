import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changeManagedPlugin } from './module-lifecycle.server'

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

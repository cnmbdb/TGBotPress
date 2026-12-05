import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initializeEnergyPlugin } from '../src/initialize.js'

function createPool({ botIds = [17], inactive = false } = {}) {
  const markers = new Set()
  const writes = []
  const client = {
    async query(sql, values = []) {
      const statement = sql.replace(/\s+/g, ' ').trim()
      if (statement === 'BEGIN' || statement === 'COMMIT' || statement === 'ROLLBACK' || statement.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [], rowCount: 0 }
      if (statement.startsWith('CREATE TABLE IF NOT EXISTS')) return { rows: [], rowCount: 0 }
      if (statement.startsWith('SELECT state FROM t_platform_plugin_lifecycle')) return { rows: inactive ? [{ state: 'draining' }] : [{ state: 'active' }], rowCount: 1 }
      if (statement.startsWith('SELECT 1 FROM t_platform_energy_plugin_initialization')) return { rows: markers.has(values[0]) ? [{ '?column?': 1 }] : [], rowCount: markers.has(values[0]) ? 1 : 0 }
      if (statement.startsWith('INSERT INTO t_platform_energy_plugin_initialization')) { markers.add(values[0]); return { rows: [], rowCount: 1 } }
      if (statement.startsWith('SELECT 1 FROM t_energy_platform LIMIT')) return { rows: [], rowCount: 0 }
      if (statement.startsWith('SELECT 1 FROM t_bind_a_send_n_config')) return { rows: [], rowCount: 0 }
      if (statement.startsWith('SELECT id FROM t_admin')) return { rows: [{ id: 1 }], rowCount: 1 }
      if (statement.startsWith('SELECT rid FROM t_telegram_bot')) return { rows: botIds.map(rid => ({ rid })), rowCount: botIds.length }
      if (statement.startsWith('SELECT 1 FROM t_energy_platform_bot')) return { rows: [], rowCount: 0 }
      if (statement.startsWith('SELECT 1 FROM t_energy_platform_package')) return { rows: [], rowCount: 0 }
      if (/^(INSERT INTO t_energy_platform|INSERT INTO t_bind_a_send_n_config|INSERT INTO t_energy_platform_bot|INSERT INTO t_energy_platform_package)/.test(statement)) { writes.push({ sql: statement, values }); return { rows: [], rowCount: 1 } }
      throw new Error(`Unexpected query: ${statement}`)
    },
    release() {},
  }
  return { pool: { async connect() { return client } }, markers, writes }
}

test('initializes only disabled, editable configuration and leaves business history untouched', async () => {
  const fixture = createPool()
  const result = await initializeEnergyPlugin(fixture.pool)
  assert.deepEqual(result, { skipped: false, inserted: 5 })
  assert.equal(fixture.writes.length, 4)
  assert.ok(fixture.writes.some(write => write.sql.includes('VALUES(\'A\',7,1,NULL,NULL,0')))
  assert.ok(fixture.writes.some(write => write.sql.includes('VALUES($1,\'A\',1,\'N\',\'N\'')))
  const packages = fixture.writes.find(write => write.sql.startsWith('INSERT INTO t_energy_platform_package'))
  assert.match(packages.sql, /VALUES\s*\(\$1,1,'65,000 能量 · 1 天',65000,1,0,0,1/)
  assert.match(packages.sql, /'131,000 能量 · 3 天',131000,3,0,0,1/)
  assert.equal(fixture.writes.some(write => /INSERT INTO t_energy_(?:wallet_trade_list|platform_order|quick_order|ai_)/.test(write.sql)), false)
})

test('does not seed when the energy plugin is disabled', async () => {
  const fixture = createPool({ inactive: true })
  const result = await initializeEnergyPlugin(fixture.pool)
  assert.deepEqual(result, { skipped: true, reason: 'plugin_inactive', inserted: 0 })
  assert.equal(fixture.writes.length, 0)
})

test('records initialization markers so a restart cannot duplicate defaults', async () => {
  const fixture = createPool()
  const first = await initializeEnergyPlugin(fixture.pool)
  const second = await initializeEnergyPlugin(fixture.pool)
  assert.equal(first.inserted, 5)
  assert.equal(second.inserted, 0)
  assert.equal(fixture.writes.length, 4)
})

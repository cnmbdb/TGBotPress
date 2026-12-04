import assert from 'node:assert/strict'
import { test } from 'node:test'
import { managedPluginStatus, changeManagedPlugin } from './module-lifecycle.server'
import { pluginCatalog } from './catalog'

function poolFixture(options: { blockers?: number; nonDrainExecutions?: number; drainExecutions?: number; dependents?: string[] } = {}) {
  let state = 'draining'
  const statements: Array<{ sql: string; params?: unknown[] }> = []
  const query = async (sql: string, params?: unknown[]) => {
    statements.push({ sql, params })
    if (sql.includes('SELECT state FROM t_platform_plugin_lifecycle')) return { rows: [{ state }], rowCount: 1 }
    if (sql.includes('t_transit_wallet_trade_list')) return { rows: [{ count: options.blockers ?? 0 }], rowCount: 1 }
    if (sql.includes('t_platform_plugin_execution')) {
      if (sql.includes('NOT (task_name=ANY')) return { rows: [{ count: options.nonDrainExecutions ?? 0 }], rowCount: 1 }
      return { rows: [{ count: options.nonDrainExecutions ?? 0 + (options.drainExecutions ?? 0) }], rowCount: 1 }
    }
    if (sql.includes('t_platform_telegram_update')) return { rows: [{ count: 0 }], rowCount: 1 }
    if (sql.includes('FROM unnest($1::text[])')) return { rows: (options.dependents ?? []).map(plugin_id => ({ plugin_id })), rowCount: (options.dependents ?? []).length }
    if (sql.includes('plugin_id=ANY($1::text[])')) return { rows: [], rowCount: 0 }
    if (sql.startsWith('INSERT INTO t_platform_plugin_lifecycle')) {
      state = String(params?.[1] ?? state)
      return { rows: [], rowCount: 1 }
    }
    return { rows: [], rowCount: 1 }
  }
  return {
    statements,
    get state() { return state },
    pool: { query, connect: async () => ({ query, release() {} }) },
  }
}

test('transit drain stops new-rate refresh and deposit discovery but retains existing settlement', async () => {
  const transit = pluginCatalog.find(plugin => plugin.id === 'transit')!
  assert.deepEqual(transit.drainTasks, ['sendtransittgmessage', 'shanduiBonus'])
})

test('idle transit drain leases do not make uninstall appear blocked', async () => {
  const fixture = poolFixture({ drainExecutions: 2 })
  const status = await managedPluginStatus(fixture.pool as never, 'transit')
  assert.equal(status.blockers, 0)
  assert.equal(status.executions, 0)
  const query = fixture.statements.find(({ sql }) => sql.includes('t_platform_plugin_execution'))
  assert.ok(query?.sql.includes('NOT (task_name=ANY'))
  assert.deepEqual(query?.params?.[1], ['sendtransittgmessage', 'shanduiBonus'])
})

test('transit can uninstall after obligations drain even if a safe drain poll is active', async () => {
  const fixture = poolFixture({ drainExecutions: 2 })
  assert.equal(await changeManagedPlugin(fixture.pool as never, 'transit', 'uninstall'), 'uninstalled')
  assert.equal(fixture.state, 'uninstalled')
})

test('transit uninstall reports a dependent plugin even before it has an explicit lifecycle row', async () => {
  const fixture = poolFixture({ dependents: ['collection'] })
  const status = await managedPluginStatus(fixture.pool as never, 'transit')
  assert.deepEqual(status.dependents, ['归集管理'])
  await assert.rejects(changeManagedPlugin(fixture.pool as never, 'transit', 'uninstall'), /plugin_has_dependents:collection/)
  assert.equal(fixture.state, 'draining')
})

test('transit uninstall still waits for business obligations and non-drain execution', async () => {
  const obligations = poolFixture({ blockers: 1 })
  await assert.rejects(changeManagedPlugin(obligations.pool as never, 'transit', 'uninstall'), /plugin_has_outstanding_business:1/)
  assert.equal(obligations.state, 'draining')
  const execution = poolFixture({ nonDrainExecutions: 1 })
  await assert.rejects(changeManagedPlugin(execution.pool as never, 'transit', 'uninstall'), /plugin_tasks_still_running:1/)
  assert.equal(execution.state, 'draining')
})

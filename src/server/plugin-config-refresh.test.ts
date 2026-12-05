import assert from 'node:assert/strict'
import { test } from 'node:test'
import { syncPluginConfigRefresh } from './plugin-config-refresh.server'

test('transit plugin package controls command sync while preserving an explicit shared override', async () => {
  const previous = process.env.PLATFORM_TELEGRAM_ACTIONS
  process.env.PLATFORM_TELEGRAM_ACTIONS = 'true'
  const sent: Array<{ method: string; payload: Record<string, unknown> }> = []
  const pool = {
    connect: async () => ({
      query: async (sql: string) => sql.includes('WITH picked') ? { rows: [{ bot_rid: 4, attempts: 1 }], rowCount: 1 } : { rows: [], rowCount: 1 },
      release() {},
    }),
    query: async (sql: string) => {
      if (sql.includes('SELECT bot_token')) return { rows: [{ bot_token: 'fixture-token' }], rowCount: 1 }
      if (sql.includes('FROM t_telegram_bot_command c')) return { rows: [
        { rid: 1, command: 'trx', description: '闪兑', command_type: 1, plugin_ids: ['transit'], manual_override: false },
        { rid: 2, command: 'z0', description: '共享汇率', command_type: 1, plugin_ids: [], manual_override: true },
        { rid: 3, command: 'buyenergy', description: '能量租用', command_type: 1, plugin_ids: ['energy'], manual_override: false },
      ], rowCount: 3 }
      if (sql.includes("plugin_id='transit'")) return { rows: [{ state: 'draining' }], rowCount: 1 }
      return { rows: [], rowCount: 1 }
    },
  }
  try {
    const result = await syncPluginConfigRefresh({
      pool: pool as never,
      enabled: true,
      dependencies: { telegram: async (_token, method, payload) => { sent.push({ method, payload: payload ?? {} }); return {} }, invalidate: async () => {} },
      logger: { error() {} },
    })
    assert.deepEqual(result, { skipped: false, processed: 1, failed: 0 })
    assert.equal(sent.length, 2)
    const published = sent.flatMap(call => (call.payload.commands as Array<{ command: string }>).map(command => command.command))
    assert.deepEqual([...new Set(published)].sort(), ['buyenergy', 'z0'])
  } finally {
    if (previous === undefined) delete process.env.PLATFORM_TELEGRAM_ACTIONS
    else process.env.PLATFORM_TELEGRAM_ACTIONS = previous
  }
})

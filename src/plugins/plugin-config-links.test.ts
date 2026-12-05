import assert from 'node:assert/strict'
import { test } from 'node:test'
import { annotatePluginConfigRows } from './plugin-config-links.server'

function fixture(options: { state?: string; targets?: string[]; manual?: boolean; effective?: boolean } = {}) {
  const calls: string[] = []
  return {
    calls,
    pool: { query: async (sql: string) => {
      calls.push(sql)
      if (sql.includes("plugin_id='transit'")) return { rows: [{ state: options.state ?? 'active' }], rowCount: 1 }
      return { rows: [{ config_rid: 7, bot_rid: 4, plugin_ids: options.targets ?? [], effective: options.effective ?? true, manual_override: options.manual ?? false }], rowCount: 1 }
    } },
  }
}

test('transit npm config rules link shared keyword replies and lifecycle-gate transit-only replies', async () => {
  const enabled = fixture({ state: 'active' })
  const enabledReply = await annotatePluginConfigRows(enabled.pool as never, 'keyreply', [{ rid: 7, bot_rid: 4, monitor_word: '帮助,/start', opt_type: 1, reply_content: '地址 ${trxusdtwallet}' }])
  assert.deepEqual(enabledReply[0].plugin_ids, ['transit'])
  assert.equal(enabledReply[0].plugin_effective, true)

  const draining = fixture({ state: 'draining' })
  const drainingReply = await annotatePluginConfigRows(draining.pool as never, 'keyreply', [{ rid: 7, bot_rid: 4, monitor_word: '帮助,/start', opt_type: 1, reply_content: '地址 ${trxusdtwallet}' }])
  assert.equal(drainingReply[0].plugin_effective, false)
})

test('shared keyreply stays effective through energy while transit-specific content is plugin-filtered', async () => {
  const shared = fixture({ state: 'draining', targets: ['energy', 'transit', 'premium'], effective: true })
  const result = await annotatePluginConfigRows(shared.pool as never, 'keyreply', [{ rid: 7, bot_rid: 4, monitor_word: '个人中心', opt_type: 8, reply_content: '个人中心' }])
  assert.equal(result[0].plugin_effective, true)
  assert.deepEqual(result[0].plugin_ids.sort(), ['energy', 'premium', 'transit'])
})

test('an explicit shared manual override suppresses automatic transit ownership', async () => {
  const manual = fixture({ state: 'draining', manual: true, targets: [], effective: true })
  const result = await annotatePluginConfigRows(manual.pool as never, 'keyreply', [{ rid: 7, bot_rid: 4, monitor_word: '闪兑', opt_type: 1, reply_content: '闪兑地址 ${trxusdtwallet}' }])
  assert.deepEqual(result[0].plugin_ids, [])
  assert.equal(result[0].plugin_manual_override, true)
})

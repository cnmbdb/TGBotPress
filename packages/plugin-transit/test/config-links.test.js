import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterTransitReplyMarkup, renderTransitSharedReply, transitPluginConfigTargets } from '../src/config-links.js'

test('transit package owns its command, keyboard, and keyreply matching rules', () => {
  assert.deepEqual(transitPluginConfigTargets('command', { command: 'TRX' }), ['transit'])
  assert.deepEqual(transitPluginConfigTargets('keyboard', { keyboard_name: '闪兑TRX' }), ['transit'])
  assert.deepEqual(transitPluginConfigTargets('keyreply', { opt_type: 1, monitor_word: '帮助,/start', reply_content: '地址：${trxusdtwallet}' }), ['transit'])
  assert.deepEqual(transitPluginConfigTargets('keyreply', { opt_type: 1, monitor_word: 'help', reply_content: 'Hello' }), [])
})

test('shared replies keep non-transit sections when transit is disabled', () => {
  const reply = '欢迎使用\n\n24小时自动兑换地址：${trxusdtwallet}\n实时汇率：${trxusdtrate}\n\n能量租用：/buyenergy\n购买会员：/buypremium'
  assert.equal(renderTransitSharedReply(reply, false), '欢迎使用\n\n能量租用：/buyenergy\n购买会员：/buypremium')
  assert.equal(renderTransitSharedReply('TRX余额为：20\nUSDT余额为：5\n能量租用：/buyenergy', false), 'TRX余额为：20\nUSDT余额为：5\n能量租用：/buyenergy')
  assert.equal(renderTransitSharedReply('[[transit]]闪兑入口[[/transit]]\n共享入口', true), '闪兑入口\n共享入口')
})

test('shared inline menus drop transit-only callbacks while preserving other plugin actions', () => {
  const markup = { inline_keyboard: [[{ text: '闪兑筛选', callback_data: 'z0' }, { text: 'TRX 充值', callback_data: 'aitrusteeshiprechargetrx' }, { text: '能量租用', callback_data: 'buyenergy' }]] }
  assert.deepEqual(filterTransitReplyMarkup(markup, false), { inline_keyboard: [[{ text: 'TRX 充值', callback_data: 'aitrusteeshiprechargetrx' }, { text: '能量租用', callback_data: 'buyenergy' }]] })
  assert.equal(filterTransitReplyMarkup(markup, true), markup)
})

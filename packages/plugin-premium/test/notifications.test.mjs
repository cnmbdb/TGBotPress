import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planPremiumNotices } from '../src/notifications.js'

const base = {
  rid: 41,
  buy_tg_uid: '123456789',
  premium_tg_username: '@premium_user',
  premium_package_month: 3,
  comments: 'bot Stars balance is insufficient',
  tg_notice_user: 'Y',
  tg_notice_admin: 'Y',
  tg_admin_uid: '987654321',
  bot_token: 'unused-fixture-token',
}

test('waiting Stars orders notify the user and admin without claiming fulfillment succeeded', () => {
  const plan = planPremiumNotices({ ...base, status: 1, fulfillment_method: 'telegram_stars' })
  assert.equal(plan.userDone, false)
  assert.equal(plan.adminDone, false)
  assert.equal(plan.notices.length, 2)
  assert.match(plan.notices.find(notice => notice.kind === 'user').text, /暂未完成/)
  assert.match(plan.notices.find(notice => notice.kind === 'admin').text, /Stars 余额不足/)
})

test('completed membership orders produce success notices', () => {
  const plan = planPremiumNotices({ ...base, status: 2, fulfillment_method: 'telegram_stars' })
  assert.equal(plan.notices.length, 2)
  assert.match(plan.notices.find(notice => notice.kind === 'user').text, /已开通成功/)
  assert.match(plan.notices.find(notice => notice.kind === 'admin').text, /有用户开通会员/)
})

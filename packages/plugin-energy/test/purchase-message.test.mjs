import { test } from 'node:test'
import assert from 'node:assert/strict'
import { energyPackagePurchaseMessage } from '../src/purchase-message.js'

test('formats Telegram purchase details with actual line breaks and only available prices', () => {
  const text = energyPackagePurchaseMessage({
    username: 'test_user', notes: '安全说明', packageName: '65K 能量', energyAmount: 65000,
    paymentOptions: [{ payment: 'trx', label: 'TRX 余额购买' }], trxPrice: '2.00', usdtPrice: '0.00', receiveWallet: 'TAddress',
  })
  assert.match(text, /\n/u)
  assert.doesNotMatch(text, /\\n/u)
  assert.match(text, /TRX 余额购买.*2\.00/su)
  assert.doesNotMatch(text, /USDT 余额购买/u)
  assert.match(text, /TAddress/u)
})

test('an unavailable balance price receives an explicit notice with real line breaks', () => {
  const text = energyPackagePurchaseMessage({ username: 'HF', packageName: '65K', energyAmount: 65000, paymentOptions: [], trxPrice: '2.00', usdtPrice: '0.00' })
  assert.equal(text, '@HF <b>此套餐尚未设置有效售价，暂不能使用余额购买，请联系管理员。</b>')
  assert.equal(text.includes('\\n'), false)
})

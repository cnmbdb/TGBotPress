import { test } from 'node:test'
import assert from 'node:assert/strict'
import { energyBalancePaymentOptions } from '../src/payment-options.js'

test('offers only package balance methods with a positive configured price', () => {
  assert.deepEqual(energyBalancePaymentOptions({ trxPrice: '2.00', usdtPrice: '0.00' }), [{ payment: 'trx', label: 'TRX 余额购买' }])
  assert.deepEqual(energyBalancePaymentOptions({ trxPrice: '0', usdtPrice: '1.25' }), [{ payment: 'usd', label: 'USDT 余额购买' }])
  assert.deepEqual(energyBalancePaymentOptions({ trxPrice: '0', usdtPrice: '0.00' }), [])
  assert.deepEqual(energyBalancePaymentOptions({ trxPrice: 'invalid', usdtPrice: '-2' }), [])
})

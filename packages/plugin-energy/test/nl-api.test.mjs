import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createNlApiRechargeRequest, NL_API_DEFAULT_BASE_URL, NL_API_ENDPOINTS } from '../src/nl-api.js'

test('NL-API uses its API-user routes, separate from admin-cookie APIs', () => {
  assert.equal(NL_API_DEFAULT_BASE_URL, 'https://tgnl-home.hfz.pw')
  assert.deepEqual(NL_API_ENDPOINTS, {
    accountInfo: '/v1/get_api_user_info',
    energyRental: '/v1/delegate_tran',
    rechargeOrders: '/v1/api-recharge-orders',
  })
})

test('NL-API recharge history and order payloads carry credentials in the POST body', () => {
  assert.deepEqual(createNlApiRechargeRequest('history', 'demo-user', 'secret'), {
    action: 'history', username: 'demo-user', password: 'secret',
  })
  assert.deepEqual(createNlApiRechargeRequest('create', 'demo-user', 'secret', 50), {
    action: 'create', username: 'demo-user', password: 'secret', amountTrx: 50,
  })
  assert.throws(() => createNlApiRechargeRequest('create', 'demo-user', 'secret', 0), /amount/)
  assert.throws(() => createNlApiRechargeRequest('history', '', 'secret'), /username/)
})

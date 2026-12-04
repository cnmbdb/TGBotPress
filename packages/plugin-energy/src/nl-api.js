export const NL_API_DEFAULT_BASE_URL = 'https://tgnl-home.hfz.pw'

export const NL_API_ENDPOINTS = Object.freeze({
  accountInfo: '/v1/get_api_user_info',
  energyRental: '/v1/delegate_tran',
  rechargeOrders: '/v1/api-recharge-orders',
})

export function createNlApiRechargeRequest(action, username, password, amountTrx) {
  if (action !== 'history' && action !== 'create') throw new TypeError('invalid NL-API recharge action')
  if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password) {
    throw new TypeError('NL-API username and password are required')
  }
  if (action === 'history') return { action, username: username.trim(), password }
  if (!Number.isSafeInteger(amountTrx) || amountTrx < 1 || amountTrx > 1_000_000) {
    throw new RangeError('NL-API recharge amount must be an integer from 1 to 1000000')
  }
  return { action, username: username.trim(), password, amountTrx }
}

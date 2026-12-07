import { decimalUnits } from './units.js'

export const TRONSCAN_TRX_PAGE_SIZE = 50
export const TRONSCAN_TRX_MAX_OFFSET = 10_000

export function tronScanTrxPageUrl(wallet, startTimestamp, endTimestamp, offset) {
  if (!Number.isInteger(offset) || offset < 0 || offset + TRONSCAN_TRX_PAGE_SIZE > TRONSCAN_TRX_MAX_OFFSET) {
    throw new RangeError('TronScan pagination exceeded safety limit')
  }
  const url = new URL('https://apilist.tronscanapi.com/api/transfer/trx')
  url.search = new URLSearchParams({
    address: wallet, direction: '2', limit: String(TRONSCAN_TRX_PAGE_SIZE), start: String(offset),
    start_timestamp: startTimestamp, end_timestamp: endTimestamp, reverse: 'false', fee: 'false',
  }).toString()
  return url
}

function parseTransfer(row, wallet) {
  if (!row || row.to !== wallet || row.confirmed !== 1 || row.revert !== 0 ||
      row.contract_ret !== 'SUCCESS' || row.cheatStatus === true ||
      row.contract_type !== 'TransferContract' || String(row.symbol).toLowerCase() !== 'trx' ||
      row.decimals !== 6 || typeof row.hash !== 'string' || !/^[a-f0-9]{64}$/i.test(row.hash) ||
      typeof row.from !== 'string' || !row.from || row.from.length > 200 ||
      !Number.isSafeInteger(row.block_timestamp) || row.block_timestamp < 0 ||
      !(typeof row.amount === 'string' || Number.isSafeInteger(row.amount)) ||
      !/^\d{1,100}$/.test(String(row.amount))) return null
  const amount = BigInt(row.amount)
  if (amount < 1_000_000n) return null
  return { hash: row.hash.toLowerCase(), from: row.from, timestamp: String(row.block_timestamp), amount: decimalUnits(String(amount)) }
}

export function parseTronScanTrxPage(payload, wallet) {
  if (!payload || payload.code !== 200 || !Array.isArray(payload.data) || payload.data.length > TRONSCAN_TRX_PAGE_SIZE) {
    const code = Number.isInteger(payload?.code) && payload.code >= 400 && payload.code <= 599 ? ' (provider code ' + payload.code + ')' : ''
    throw new Error('invalid TronScan TRX response' + code)
  }
  return {
    count: payload.data.length,
    trades: payload.data.map(row => parseTransfer(row, wallet)).filter(Boolean),
  }
}

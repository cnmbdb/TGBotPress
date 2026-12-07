import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { manifest } from '@tgbotpress/plugin-energy'
import { parseTronScanTrxPage, tronScanTrxPageUrl } from '@tgbotpress/plugin-energy/poll.js'

const wallet = 'TWd4WrZ9wn84f5x1hZhL4DHvk738ns5jwb'
const transfer = {
  hash: 'a'.repeat(64), from: 'TDqSquXBgUCLYvYC4XZgrprLK589dkhSCf', to: wallet,
  block_timestamp: 1777055139000, amount: '2500001', confirmed: 1, revert: 0,
  contract_type: 'TransferContract', contract_ret: 'SUCCESS', symbol: 'trx', decimals: 6,
}

test('energy runtime manifest version matches the npm package version', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(manifest.id, 'energy')
  assert.equal(manifest.version, pkg.version)
})

test('requests a bounded, ascending range of incoming TRX transfers', () => {
  const url = tronScanTrxPageUrl(wallet, '1700000000000', '1800000000000', 50)
  assert.equal(url.origin + url.pathname, 'https://apilist.tronscanapi.com/api/transfer/trx')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    address: wallet, start_timestamp: '1700000000000', end_timestamp: '1800000000000',
    direction: '2', limit: '50', start: '50', reverse: 'false', fee: 'false',
  })
  assert.throws(() => tronScanTrxPageUrl(wallet, '0', '1800000000000', 10_000), /pagination/)
})

test('extracts exact amounts only for confirmed successful incoming native transfers', () => {
  const data = [transfer, { ...transfer, to: transfer.from }, { ...transfer, confirmed: 0 },
    { ...transfer, revert: 1 }, { ...transfer, contract_ret: 'REVERT' },
    { ...transfer, cheatStatus: true }, { ...transfer, symbol: 'usdt' },
    { ...transfer, amount: Number.MAX_SAFE_INTEGER + 1 }, { ...transfer, amount: '999999' }]
  assert.deepEqual(parseTronScanTrxPage({ code: 200, page_size: data.length, data }, wallet), {
    count: data.length, trades: [{ hash: transfer.hash, from: transfer.from, timestamp: '1777055139000', amount: '2.500001' }],
  })
})

test('treats an empty success differently from an API error and never leaks its body', () => {
  assert.deepEqual(parseTronScanTrxPage({ code: 200, page_size: 0, data: [] }, wallet), { count: 0, trades: [] })
  assert.throws(() => parseTronScanTrxPage({ code: 429, data: [], message: 'private payload' }, wallet),
    { message: 'invalid TronScan TRX response (provider code 429)' })
  assert.throws(() => parseTronScanTrxPage({ total: 0, data: [] }, wallet), /invalid TronScan TRX response/)
})

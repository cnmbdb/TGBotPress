function positivePrice(value) {
  const match = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/u.exec(String(value ?? '').trim())
  if (!match) return false
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0') > 0n
}

export function energyBalancePaymentOptions({ trxPrice, usdtPrice } = {}) {
  const options = []
  if (positivePrice(trxPrice)) options.push({ payment: 'trx', label: 'TRX 余额购买' })
  if (positivePrice(usdtPrice)) options.push({ payment: 'usd', label: 'USDT 余额购买' })
  return options
}

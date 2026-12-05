function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}

export function energyPackagePurchaseMessage({ username = '', notes = '', packageName, energyAmount, paymentOptions, trxPrice, usdtPrice, receiveWallet = '' }) {
  const prefix = username ? `@${escapeHtml(username)} ` : ''
  if (!paymentOptions?.length) return `${prefix}<b>此套餐尚未设置有效售价，暂不能使用余额购买，请联系管理员。</b>`
  const prices = paymentOptions.map(option => {
    const amount = option.payment === 'trx' ? trxPrice : usdtPrice
    return `<b>${escapeHtml(option.label)}：</b><code>${escapeHtml(amount)}</code>`
  }).join('\n')
  return `${prefix}<b>请核对套餐和购买地址，再选择余额支付方式</b>\n\n${notes}\n➖➖➖➖➖➖➖➖\n<b>当前套餐：</b>${escapeHtml(packageName)}\n<b>套餐能量：</b>${energyAmount}\n${prices}\n<b>购买地址：</b><code>${escapeHtml(receiveWallet)}</code>\n付款成功后，能量将自动发货到购买地址。`
}

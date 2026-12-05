const monitorCallbacks = new Set(['monitorddaddress', 'monitordeleteaddress', 'monitorwalletbuy', 'buywalletmonitor5', 'buywalletmonitor10', 'buywalletmonitor20', 'buywalletmonitor50', 'buywalletmonitor100', 'buywalletmonitor200'])
const monitorCallbackPattern = /^monitorwallet(?:_|update|updatewallet|func|updatefunc)/u

function monitorKeyboardLabel(value) {
  return String(value ?? '').normalize('NFKC').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE00}-\u{FE0F}]/gu, '').replace(/[\s\p{P}\p{S}]/gu, '')
}

function isMonitorButtonText(value) {
  return ['钱包监控', '监控钱包', '钱包监听', '监听钱包'].includes(monitorKeyboardLabel(value))
}

export function matchesDisabledUpdate(update) {
  const callback = update?.callback_query
  if (callback) {
    const message = callback.message
    const data = String(callback.data ?? '')
    return message?.chat?.type === 'private'
      && String(message.chat.id) === String(callback.from?.id ?? '')
      && !callback.from?.is_bot
      && (monitorCallbacks.has(data) || monitorCallbackPattern.test(data))
  }
  const message = update?.message
  return message?.chat?.type === 'private'
    && !message.from?.is_bot
    && isMonitorButtonText(message.text)
}

export function disabledUpdateResponse(update) {
  if (update?.callback_query) {
    return { text: '监控管理插件已停用，旧按钮已移除。', showAlert: true, removeInlineKeyboard: true }
  }
  if (update?.message) {
    return { text: '监控管理插件已停用，旧键盘已移除。', removeReplyKeyboard: true }
  }
  return null
}

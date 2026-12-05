const transitKeywords = ['闪兑trx', 'usdt兑trx', 'trx兑换', '换trx', '闪兑', 'trx', 'z0']
const transitPlaceholders = /\$\{(?:trxusdtrate|trxusdtwallet|trxusdtshownotes|trx10usdtrate|trx100usdtrate|trx1000usdtrate)\}/iu
const transitText = /24小时自动兑换地址|进\s*u\s*即兑|全自动返\s*trx|只支持\s*1\s*usdt|请勿.*(?:交易所|中心化钱包)|实时汇率/iu
const transitCallbacks = /^z[0-3]$/iu

export function transitPluginConfigTargets(type, config = {}) {
  const name = String(type === 'command' ? config.command ?? '' : type === 'keyboard' ? config.keyboard_name ?? '' : config.monitor_word ?? '').trim().toLowerCase()
  const optType = Number(config.opt_type ?? 0)
  if (type === 'command' && ['trx', 'z0'].includes(name)) return ['transit']
  if (type === 'keyboard' && ['闪兑trx', 'trx兑换', '欧意汇率'].some(value => name.includes(value.toLowerCase()))) return ['transit']
  if (type !== 'keyreply') return []
  if ([8, 9].includes(optType)) return ['transit']
  const content = String(config.reply_content ?? '')
  if (transitPlaceholders.test(content) || transitText.test(content)) return ['transit']
  if (optType === 1 && name.split(',').some(value => transitKeywords.includes(value.replace(/[💹🏧]/gu, '').trim()))) return ['transit']
  return []
}

export function renderTransitSharedReply(content, enabled) {
  const source = String(content ?? '').replace(/\\n/g, '\n')
  const marked = /\[\[transit\]\]([\s\S]*?)\[\[\/transit\]\]/giu
  if (enabled) return source.replace(marked, '$1')
  const withoutMarked = source.replace(marked, '')
  return withoutMarked.split('\n').filter(line => !transitPlaceholders.test(line) && !transitText.test(line)).join('\n').replace(/\n{3,}/gu, '\n\n').trim()
}

export function filterTransitReplyMarkup(markup, enabled) {
  if (enabled || !markup || typeof markup !== 'object' || !Array.isArray(markup.inline_keyboard)) return markup
  const rows = markup.inline_keyboard.map(row => Array.isArray(row) ? row.filter(button => !transitCallbacks.test(String(button?.callback_data ?? ''))) : row).filter(row => !Array.isArray(row) || row.length > 0)
  return { ...markup, inline_keyboard: rows }
}

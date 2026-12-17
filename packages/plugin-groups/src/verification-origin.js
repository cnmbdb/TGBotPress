const development = () => ['local', 'dev', 'development', 'test'].includes((process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase())

export const telegramVerificationPath = '/api/telegram/verify'

function parseOrigin(raw) {
  try {
    const url = new URL(raw)
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return
    if (url.protocol !== 'https:' && !(development() && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return
    return url
  } catch { /* Invalid or missing. */ }
}

export function telegramVerificationOrigin() {
  const publicValue = process.env.TELEGRAM_VERIFICATION_ORIGIN || process.env.WEBHOOK_PUBLIC_ORIGIN
  const configured = parseOrigin(publicValue || (development() ? process.env.PLATFORM_ORIGIN : undefined))
  if (!configured) return
  if (!development() && configured.hostname === parseOrigin(process.env.PLATFORM_ORIGIN)?.hostname) return
  return configured.origin
}

export function telegramVerificationUrl(token) {
  const origin = telegramVerificationOrigin()
  if (!origin) return
  const url = new URL(telegramVerificationPath, origin)
  url.searchParams.set('verify', token)
  return url.href
}

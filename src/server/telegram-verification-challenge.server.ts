import { telegramVerificationOrigin, telegramVerificationPath } from '../../packages/plugin-groups/src/verification-origin.js'

export function telegramVerificationChallenge(fetcher: typeof fetch = fetch) {
  const getSiteKey = () => process.env.TELEGRAM_VERIFICATION_TURNSTILE_SITE_KEY?.trim()
  const getSecret = () => process.env.TELEGRAM_VERIFICATION_TURNSTILE_SECRET?.trim()
  return {
    origin: telegramVerificationOrigin,
    path: telegramVerificationPath,
    siteKey: () => getSecret() ? getSiteKey() : undefined,
    async verify(request: Request, tokenHash: string) {
      const secret = getSecret(), origin = telegramVerificationOrigin()
      if (!secret || !origin || !request.body) return false
      const reader = request.body.getReader()
      try {
        const decoder = new TextDecoder()
        let body = '', bytes = 0
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          bytes += value.length
          if (bytes > 8_192) { void reader.cancel().catch(() => undefined); return false }
          body += decoder.decode(value, { stream: true })
        }
        const proof: unknown = JSON.parse(body + decoder.decode())?.turnstileToken
        if (typeof proof !== 'string' || !proof || proof.length > 2048) return false
        const response = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST', body: new URLSearchParams({ secret, response: proof }),
          signal: AbortSignal.timeout(5000), redirect: 'error',
        })
        if (!response.ok) return false
        const verified = await response.json()
        return verified.success === true && verified.action === 'telegram_verify' &&
          verified.hostname === new URL(origin).hostname && verified.cdata === tokenHash
      } catch {
        return false
      } finally {
        reader.releaseLock()
      }
    },
  }
}

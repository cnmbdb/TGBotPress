import { isIP } from 'node:net'
import { NL_API_DEFAULT_BASE_URL } from './nl-api.js'

const cache = new Map()

function parseBaseUrl(raw) {
  try {
    const url = new URL(raw)
    const hostname = url.hostname.toLowerCase()
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      hostname === 'localhost' || hostname.endsWith('.localhost') || isIP(hostname.replace(/^\[|\]$/g, '')) !== 0 ||
      hostname.startsWith('10.') || hostname.startsWith('127.') || hostname.startsWith('169.254.') || hostname.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[01])\./.test(hostname)) return null
    url.pathname = url.pathname.replace(/\/$/, '')
    return url
  } catch {
    return null
  }
}

function numericPrice(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? String(value) : null
}

function pricingBase(comments) {
  const override = String(comments ?? '').match(/nl_api_url=([^\s]+)/i)?.[1]
  const raw = process.env.NL_API_BASE_URL?.trim() || override || NL_API_DEFAULT_BASE_URL
  return parseBaseUrl(raw)
}

export async function loadDownstreamPoolPrices({ username, password, comments, fetcher = fetch } = {}) {
  if (!username || !password) return null
  const baseUrl = pricingBase(comments)
  if (!baseUrl) return null
  const cacheKey = `${baseUrl.origin}|EP001`
  const existing = cache.get(cacheKey)
  if (existing && existing.expiresAt > Date.now()) return existing.value

  const request = (async () => {
    try {
      const target = new URL(baseUrl)
      target.pathname = `${target.pathname.replace(/\/$/, '')}/v1/get_downstream_pricing`
      const response = await fetcher(target, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
        signal: AbortSignal.timeout(8_000),
        redirect: 'error',
        cache: 'no-store',
      })
      if (!response.ok) return null
      const payload = await response.json().catch(() => null)
      const pricing = payload?.success === true ? payload.data : null
      if (!pricing || typeof pricing !== 'object' || Array.isArray(pricing) || pricing.energyPoolId !== 'EP001') return null
      return {
        cost1HourTrx: numericPrice(pricing.cost1HourTrx),
        cost1DayTrx: numericPrice(pricing.cost1DayTrx),
        cost3DayTrx: numericPrice(pricing.cost3DayTrx),
        cost30DayTrx: numericPrice(pricing.cost30DayTrx),
        costBishuTrx: numericPrice(pricing.costBishuTrx),
      }
    } catch {
      return null
    }
  })()

  cache.set(cacheKey, { expiresAt: Date.now() + 15_000, value: request })
  if (cache.size > 64) {
    for (const [key, entry] of cache) if (entry.expiresAt <= Date.now()) cache.delete(key)
    while (cache.size > 64) cache.delete(cache.keys().next().value)
  }
  return request
}

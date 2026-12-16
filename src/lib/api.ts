import { translateApiMessage } from './api-messages'
export class ApiError extends Error { constructor(public status: number, message: string) { super(message) } }
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const apiUrl = url.startsWith('/api/') && !url.startsWith('/api/telegram/getdata') ? url.replace(/^(\/api\/[^?]+)(\?.*)?$/, (_match, path, query = '') => `${path.endsWith('/') ? path : `${path}/`}${query}`) : url
  const response = await fetch(apiUrl, { credentials: 'same-origin', ...init })
  let data: unknown
  try {
    data = await response.json()
  } catch {
    const message = response.redirected || response.status === 401
      ? '后台登录已失效，请刷新页面后重新验证'
      : response.status >= 500
        ? `后台暂时无法处理请求（HTTP ${response.status}）`
        : '后台返回了非 JSON 响应，请刷新页面后重试'
    throw new ApiError(response.ok ? (response.redirected ? 401 : 502) : response.status, translateApiMessage(message))
  }
  const payload = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null
  if (!response.ok) throw new ApiError(response.status, translateApiMessage(typeof payload?.message === 'string' ? payload.message : '操作失败'))
  if (apiUrl === '/api/auth/logout/' && typeof window !== 'undefined' && typeof payload?.accessLogoutUrl === 'string' && payload.accessLogoutUrl) {
    window.location.assign(payload.accessLogoutUrl)
    return await new Promise<T>(() => {})
  }
  if (typeof payload?.message === 'string') {
    const message = translateApiMessage(payload.message)
    if (message !== payload.message) return { ...payload, message } as T
  }
  return data as T
}

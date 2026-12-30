import { createRequire } from 'node:module'

export const manifest = {
  id: 'image', name: 'Token 中转站生图',
  version: createRequire(import.meta.url)('../package.json').version,
  hostRange: '>=1.0.0 <2.0.0', sdkVersion: '0.1.0',
  dependencies: [], menuRoutes: [], apiRoutes: [], tasks: [], drainTasks: [], configTypes: ['command'],
}

export async function generateImage({ baseURL, apiKey, model }, prompt, request = fetch) {
  const url = new URL(baseURL)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !apiKey?.trim() || !model?.trim()) throw new Error('image_config_invalid')
  if (!prompt?.trim() || prompt.length > 4000) throw new Error('image_prompt_invalid')
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') + '/v1/images/generations'
  const response = await request(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
    headers: { authorization: 'Bearer ' + apiKey.trim(), 'content-type': 'application/json' },
    body: JSON.stringify({ model: model.trim(), prompt: prompt.trim(), n: 1 }),
  })
  if (!response.ok) throw new Error('image_http_' + response.status)
  let size = 0
  const chunks = []
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > 15_000_000) throw new Error('image_response_too_large')
    chunks.push(chunk)
  }
  const item = JSON.parse(Buffer.concat(chunks).toString()).data?.[0]
  if (item?.b64_json) {
    const bytes = Buffer.from(item.b64_json, 'base64')
    if (bytes.length && bytes.length <= 10_000_000) return bytes
  }
  if (item?.url && URL.canParse(item.url)) {
    const photo = new URL(item.url)
    if (photo.protocol === 'https:' && !photo.username && !photo.password) return photo.href
  }
  throw new Error('image_response_invalid')
}

export async function handleMessage(message, { config, authorize, reply, sendPhoto, request }) {
  const match = /^\/image(?:\s+([\s\S]*))?$/u.exec(message?.text ?? '')
  if (!match || message.chat?.type !== 'private' || message.from?.is_bot) return false
  if (!message.from?.id || !await authorize(message.from.id)) {
    await reply('暂无生图权限。')
  } else if (!match[1]?.trim()) {
    await reply('用法 /image 画面描述')
  } else {
    try {
      const photo = await generateImage(config, match[1], request)
      await sendPhoto(photo)
    } catch {
      await reply('生图或发送失败，请联系管理员核对请求记录。')
    }
  }
  return true
}

export const plugin = { manifest, handleMessage }

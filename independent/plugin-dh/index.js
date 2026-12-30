import { readFileSync } from 'node:fs'

export const manifest = {
  id: 'dh',
  name: '群组频道导航',
  version: JSON.parse(readFileSync(new URL('./package.json', import.meta.url))).version,
  sdkVersion: '0.1.0',
  hostRange: '>=1.0.0 <2.0.0',
  dependencies: [], menuRoutes: [], apiRoutes: [], tasks: [], drainTasks: [], configTypes: [],
}

export function navigation(text, entries) {
  const match = /^\/(?:dh|nav)(?:\s+(.*))?$/iu.exec(text.trim())
  if (!match) return null
  const query = (match[1] ?? '').trim().toLowerCase()
  const rows = []
  for (const { type, title, username, enabled } of entries) {
    if (enabled === false || !['group', 'channel'].includes(type)) continue
    if (typeof username !== 'string' || !/^[a-z][a-z0-9_]{3,31}$/i.test(username)) continue
    if (typeof title !== 'string' || !title.trim()) continue
    if (![title, username].some(value => value.toLowerCase().includes(query))) continue
    rows.push([{ text: (type === 'group' ? '群组 · ' : '频道 · ') + title.trim().slice(0, 50), url: 'https://t.me/' + username }])
    if (rows.length === 20) break
  }
  return rows.length ? { text: manifest.name, reply_markup: { inline_keyboard: rows } }
    : { text: '没有找到匹配的群组或频道' }
}

export const plugin = { manifest, navigation }

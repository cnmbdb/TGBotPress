import { createRequire } from 'node:module'
import { readFile, realpath } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { identity, run } from './api.server'
import { db } from './db.server'

const require = createRequire(import.meta.url)
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
export function pluginAdminUi(request: Request) {
  return run(async () => {
    const user = await identity(request)
    const url = new URL(request.url)
    if (url.searchParams.get('plugin') !== 'energy') return new Response('Not found', { status: 404, headers })
    if (!user.roles.includes('超级管理员') && !user.permissions.includes('能量管理') && !user.routes.some(route => route.startsWith('admin.energy.'))) return new Response('Forbidden', { status: 403, headers })
    const state = await db.query<{ state: string }>("SELECT state FROM t_platform_plugin_lifecycle WHERE plugin_id='energy'")
    if (state.rows[0]?.state === 'uninstalled') return new Response('Not found', { status: 404, headers })
    let entry: string
    try { entry = require.resolve('@tgbotpress/plugin-energy/admin-ui') }
    catch (error: any) {
      if (error?.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED' && error?.code !== 'MODULE_NOT_FOUND') throw error
      entry = resolve(process.cwd(), 'packages/plugin-energy/src/admin-ui.js')
    }
    const realEntry = await realpath(entry)
    const manifest = JSON.parse(await readFile(resolve(dirname(realEntry), '..', 'package.json'), 'utf8'))
    if (manifest.name !== '@tgbotpress/plugin-energy' || manifest.tgbotpressAdminUiApi !== 1 || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(manifest.version)) throw new Error('plugin_ui_manifest_invalid')
    if (url.searchParams.has('info')) return Response.json({ version: manifest.version }, { headers })
    if (url.searchParams.get('version') !== manifest.version) return new Response('Plugin version changed', { status: 409, headers })
    const asset = url.searchParams.get('asset')
    if (asset && asset !== 'css') return new Response('Not found', { status: 404, headers })
    const code = await readFile(asset === 'css' ? resolve(dirname(realEntry), 'admin-ui.css') : realEntry)
    return new Response(code, { headers: { ...headers, 'Content-Type': asset === 'css' ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } })
  })
}

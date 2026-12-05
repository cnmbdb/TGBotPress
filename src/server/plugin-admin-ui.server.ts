import { createRequire } from 'node:module'
import { readFile, realpath } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { identity, run } from './api.server'
import { db } from './db.server'
import { pluginCatalog } from '../plugins/catalog'

const require = createRequire(import.meta.url)
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
export function pluginAdminUi(request: Request) {
  return run(async () => {
    const user = await identity(request)
    const url = new URL(request.url)
    const pluginId = url.searchParams.get('plugin') || ''
    if (!/^[a-z][a-z0-9-]{0,63}$/.test(pluginId)) return new Response('Not found', { status: 404, headers })
    const plugin = pluginCatalog.find(item => item.id === pluginId)
    if (!plugin) return new Response('Not found', { status: 404, headers })
    if (!user.roles.includes('超级管理员') && !plugin.menuRoutes.some(route => user.routes.includes(route))) return new Response('Forbidden', { status: 403, headers })
    const state = await db.query<{ state: string }>('SELECT state FROM t_platform_plugin_lifecycle WHERE plugin_id=$1', [pluginId])
    if (state.rows[0]?.state === 'uninstalled') return new Response('Not found', { status: 404, headers })
    const packageName = `@tgbotpress/plugin-${pluginId}`
    let entry: string
    try { entry = require.resolve(`${packageName}/admin-ui`) }
    catch (error: any) { if (error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED' || error?.code === 'MODULE_NOT_FOUND') return new Response('Plugin admin UI is unavailable', { status: 404, headers }); throw error }
    const realEntry = await realpath(entry)
    const manifest = JSON.parse(await readFile(resolve(dirname(realEntry), '..', 'package.json'), 'utf8'))
    if (manifest.name !== packageName || manifest.tgbotpressAdminUiApi !== 1 || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(manifest.version)) throw new Error('plugin_ui_manifest_invalid')
    if (url.searchParams.has('info')) return Response.json({ version: manifest.version }, { headers })
    if (url.searchParams.get('version') !== manifest.version) return new Response('Plugin version changed', { status: 409, headers })
    const asset = url.searchParams.get('asset')
    if (asset && (asset !== 'css' || typeof manifest.exports?.['./admin-ui.css'] !== 'string')) return new Response('Not found', { status: 404, headers })
    const code = await readFile(asset === 'css' ? require.resolve(`${packageName}/admin-ui.css`) : realEntry)
    return new Response(code, { headers: { ...headers, 'Content-Type': asset === 'css' ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } })
  })
}

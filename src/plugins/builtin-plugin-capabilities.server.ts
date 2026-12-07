import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import type { Pool } from 'pg'
import { pluginCatalog } from './catalog'
import { managedModuleIds, type ManagedModuleId } from './module-lifecycle.server'

export type DisabledPluginUpdateResponse = {
  text?: string
  showAlert?: boolean
  removeInlineKeyboard?: boolean
  removeReplyKeyboard?: boolean
}

type LifecycleHooks = {
  matchesDisabledUpdate?: (update: Record<string, unknown>) => boolean | Promise<boolean>
  disabledUpdateResponse?: (update: Record<string, unknown>) => DisabledPluginUpdateResponse | null | Promise<DisabledPluginUpdateResponse | null>
}

const require = createRequire(import.meta.url)
const capabilityCache = new Map<string, Promise<Record<string, unknown> | null>>()
export type BuiltinPluginCapabilityFile = `${string}.js`

/** Built-in plugin capabilities resolve through node_modules so the active npm
 * package version can supply feature code without embedding it in the host. */
export function loadBuiltinPluginCapability(pluginId: string, capability: BuiltinPluginCapabilityFile): Promise<Record<string, unknown> | null> {
  if (!pluginCatalog.some(plugin => plugin.id === pluginId)) return Promise.resolve(null)
  if (!/^[a-z0-9][a-z0-9-]*\.js$/u.test(capability)) return Promise.resolve(null)
  let entry: string
  try {
    entry = require.resolve(`@tgbotpress/plugin-${pluginId}/${capability}`)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code
    if (code === 'MODULE_NOT_FOUND' || code === 'ERR_MODULE_NOT_FOUND' || code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') return Promise.resolve(null)
    return Promise.reject(error)
  }
  const cacheKey = `${pluginId}:${capability}:${entry}`
  const cached = capabilityCache.get(cacheKey)
  if (cached) return cached
  const loading = import(pathToFileURL(entry).href) as Promise<Record<string, unknown>>
  capabilityCache.set(cacheKey, loading)
  return loading
}

export async function disabledBuiltinPluginUpdateOwner(update: Record<string, unknown>, pool: Pick<Pool, 'query'>): Promise<ManagedModuleId | null> {
  for (const pluginId of managedModuleIds) {
    const capability = await loadBuiltinPluginCapability(pluginId, 'lifecycle-hooks.js') as LifecycleHooks | null
    if (typeof capability?.matchesDisabledUpdate !== 'function' || !await capability.matchesDisabledUpdate(update)) continue
    const state = await pool.query<{ state: string }>('SELECT state FROM t_platform_plugin_lifecycle WHERE plugin_id=$1', [pluginId])
    if (state.rows[0]?.state && state.rows[0].state !== 'active') return pluginId
  }
  return null
}

export async function disabledBuiltinPluginUpdateResponse(pluginId: string, update: Record<string, unknown>) {
  const capability = await loadBuiltinPluginCapability(pluginId, 'lifecycle-hooks.js') as LifecycleHooks | null
  return typeof capability?.disabledUpdateResponse === 'function' ? capability.disabledUpdateResponse(update) : null
}
